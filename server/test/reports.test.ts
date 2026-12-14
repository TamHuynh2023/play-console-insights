import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { FixtureClient, type GoogleClient, type GoogleRequest } from "../src/http.js";
import {
  parseCsv,
  parseEarningsDate,
  parseEarningsZip,
  parseReportObject,
  syncReports,
} from "../src/reports.js";
import { openStore } from "../src/store.js";

const fixturesDir = fileURLToPath(
  new URL("../../plugins/play-console-insights/server/fixtures", import.meta.url),
);

function utf16leBom(text: string): Uint8Array {
  const body = new Uint8Array(text.length * 2);
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    body[index * 2] = code & 0xff;
    body[index * 2 + 1] = code >> 8;
  }
  const bytes = new Uint8Array(body.length + 2);
  bytes[0] = 0xff;
  bytes[1] = 0xfe;
  bytes.set(body, 2);
  return bytes;
}

function utf8Bom(text: string): Uint8Array {
  const body = new TextEncoder().encode(text);
  const bytes = new Uint8Array(body.length + 3);
  bytes[0] = 0xef;
  bytes[1] = 0xbb;
  bytes[2] = 0xbf;
  bytes.set(body, 3);
  return bytes;
}

function tempStore(): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(path.join(tmpdir(), "pci-reports-"));
  return {
    dir,
    cleanup: () => {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function earningsZip(csv: string, name = "earnings_202611.csv"): Uint8Array {
  return zipSync({ [name]: strToU8(csv) });
}

const EARNINGS_HEADER =
  "Transaction Date,Transaction Type,Product id,Buyer Country,Merchant Currency,Amount (Merchant Currency)";

describe("parseCsv", () => {
  it("decodes UTF-16LE with a BOM and keeps commas inside quotes", () => {
    const table = parseCsv(utf16leBom('Date,Value\r\n2026-12-01,"1,234"\r\n'));
    expect(table.header).toEqual(["Date", "Value"]);
    expect(table.rows).toEqual([["2026-12-01", "1,234"]]);
  });

  it("decodes UTF-8 with a BOM and unescapes doubled quotes", () => {
    const table = parseCsv(utf8Bom('"Header, one","He said ""hi"""\r\n"a,b","c""d"'));
    expect(table.header).toEqual(["Header, one", 'He said "hi"']);
    expect(table.rows).toEqual([["a,b", 'c"d']]);
  });

  it("handles LF endings and a trailing newline", () => {
    const table = parseCsv(new TextEncoder().encode("Date,Value\n2026-12-01,5\n"));
    expect(table.header).toEqual(["Date", "Value"]);
    expect(table.rows).toEqual([["2026-12-01", "5"]]);
  });
});

describe("report column mapping", () => {
  it("maps headers by case and whitespace normalized aliases", () => {
    const csv =
      "date,package name,DAILY   DEVICE installs,Active  device  INSTALLS\n2026-12-01,com.example.app,42,1000\n";
    const parsed = parseReportObject(
      "stats/installs/installs_com.example.app_202612_overview.csv",
      new TextEncoder().encode(csv),
      ["com.example.app"],
    );
    expect(parsed.points).toContainEqual({
      kpi: "daily_device_installs",
      app: "com.example.app",
      date: "2026-12-01",
      value: 42,
      dims: {},
    });
    expect(parsed.points.find((point) => point.kpi === "active_device_installs")?.value).toBe(
      1000,
    );
  });

  it("warns about missing KPI columns without failing the file", () => {
    const csv = "Date,Package Name,Daily Device Installs\n2026-12-01,com.example.app,42\n";
    const parsed = parseReportObject(
      "stats/installs/installs_com.example.app_202612_overview.csv",
      new TextEncoder().encode(csv),
      ["com.example.app"],
    );
    expect(parsed.points).toHaveLength(1);
    expect(parsed.warnings.some((warning) => warning.includes("Daily User Installs"))).toBe(true);
  });

  it("skips files without a Date column", () => {
    const csv = "Package Name,Daily Device Installs\ncom.example.app,42\n";
    const parsed = parseReportObject(
      "stats/installs/installs_com.example.app_202612_overview.csv",
      new TextEncoder().encode(csv),
      ["com.example.app"],
    );
    expect(parsed.points).toEqual([]);
    expect(parsed.warnings.some((warning) => warning.includes("Date"))).toBe(true);
  });
});

describe("earnings", () => {
  it("parses month names without locale guessing", () => {
    expect(parseEarningsDate("Dec 3, 2026")).toBe("2026-12-03");
    expect(parseEarningsDate("November 30, 2026")).toBe("2026-11-30");
    expect(parseEarningsDate("not a date")).toBeNull();
  });

  it("sums net revenue, gross charges and nets out refunds and fees", () => {
    const csv = [
      EARNINGS_HEADER,
      '"Dec 3, 2026",Charge,com.example.app,US,USD,12.99',
      '"Dec 3, 2026",Google fee,com.example.app,US,USD,-3.90',
      '"Dec 6, 2026",Charge refund,com.example.app,US,USD,-12.99',
      '"Dec 8, 2026",Charge,com.example.app,VN,USD,7.50',
      '"Dec 9, 2026",Charge,com.example.other,US,USD,99.00',
    ].join("\r\n");
    const parsed = parseEarningsZip(earningsZip(csv), {
      month: "202612",
      apps: ["com.example.app"],
    });
    const overall = parsed.points.filter(
      (point) => Object.keys(point.dims).length === 0,
    );
    const net = overall.filter((point) => point.kpi === "revenue_net");
    const gross = overall.filter((point) => point.kpi === "revenue_gross");
    expect(net.reduce((sum, point) => sum + point.value, 0)).toBeCloseTo(3.6, 10);
    expect(gross.reduce((sum, point) => sum + point.value, 0)).toBeCloseTo(20.49, 10);
    expect(net.map((point) => point.date)).toEqual(["2026-12-03", "2026-12-06", "2026-12-08"]);
    expect(net[0]?.currency).toBe("USD");
    expect(parsed.warnings).toEqual([]);
  });

  it("keeps the first merchant currency and warns when a month mixes currencies", () => {
    const csv = [
      EARNINGS_HEADER,
      '"Dec 3, 2026",Charge,com.example.app,US,USD,10',
      '"Dec 4, 2026",Charge,com.example.app,VN,VND,20000',
    ].join("\r\n");
    const parsed = parseEarningsZip(earningsZip(csv), {
      month: "202612",
      apps: ["com.example.app"],
    });
    expect(parsed.warnings).toHaveLength(1);
    expect(parsed.warnings[0]).toContain("merchant currency");
    expect(parsed.points.every((point) => point.currency === "USD")).toBe(true);
  });

  it("warns instead of throwing when a required earnings column is missing", () => {
    const csv = ["Transaction Date,Transaction Type,Product id", '"Dec 3, 2026",Charge,com.example.app'].join(
      "\r\n",
    );
    const parsed = parseEarningsZip(earningsZip(csv), {
      month: "202612",
      apps: ["com.example.app"],
    });
    expect(parsed.points).toEqual([]);
    expect(parsed.warnings[0]).toContain("missing required column");
  });
});

describe("syncReports", () => {
  it("downloads the fixture bucket, stores points and is idempotent", async () => {
    const { dir, cleanup } = tempStore();
    const store = openStore(dir);
    try {
      const client = new FixtureClient(fixturesDir);
      const now = new Date("2026-12-14T12:00:00Z");
      const first = await syncReports(client, store, {
        bucket: "pubsite_prod_rev_demo",
        apps: ["com.example.app"],
        months: 3,
        now,
      });
      expect(first.downloaded).toBe(9);
      expect(first.skipped).toBe(0);
      expect(first.points).toBeGreaterThan(0);
      expect(first.warnings).toEqual([]);
      expect(first.apps).toEqual(["com.example.app"]);
      expect(first.coverage).toContainEqual(
        expect.objectContaining({
          app: "com.example.app",
          kpi: "daily_user_installs",
          from: "2026-11-01",
          to: "2026-12-07",
        }),
      );
      expect(first.coverage).toContainEqual(
        expect.objectContaining({
          app: "com.example.app",
          kpi: "revenue_net",
          from: "2026-11-03",
          to: "2026-11-09",
        }),
      );
      expect(client.calls.some((call) => call.url.includes("_device"))).toBe(false);

      const installs = store.readPoints({
        app: "com.example.app",
        kpis: ["daily_user_installs"],
        from: "2026-11-01",
        to: "2026-12-07",
      });
      expect(installs.reduce((sum, point) => sum + point.value, 0)).toBe(1871);

      const revenue = store.readPoints({
        app: "com.example.app",
        kpis: ["revenue_net"],
        from: "2026-11-01",
        to: "2026-11-30",
      });
      expect(revenue.reduce((sum, point) => sum + point.value, 0)).toBeCloseTo(5.25, 10);
      expect(revenue[0]?.currency).toBe("USD");

      const second = await syncReports(client, store, {
        bucket: "pubsite_prod_rev_demo",
        apps: ["com.example.app"],
        months: 3,
        now,
      });
      expect(second.downloaded).toBe(0);
      expect(second.skipped).toBe(9);
      expect(second.points).toBe(0);
    } finally {
      store.close();
      cleanup();
    }
  });

  it("keeps only the requested number of months", async () => {
    const { dir, cleanup } = tempStore();
    const store = openStore(dir);
    try {
      const client = new FixtureClient(fixturesDir);
      const result = await syncReports(client, store, {
        bucket: "pubsite_prod_rev_demo",
        apps: ["com.example.app"],
        months: 1,
        now: new Date("2026-12-14T12:00:00Z"),
      });
      expect(result.downloaded).toBe(4);
      expect(result.coverage.some((entry) => entry.kpi === "revenue_net")).toBe(false);
    } finally {
      store.close();
      cleanup();
    }
  });

  it("follows listing page tokens", async () => {
    class ListingClient implements GoogleClient {
      readonly requests: GoogleRequest[] = [];

      async request<T>(req: GoogleRequest): Promise<T> {
        this.requests.push(req);
        if (req.query?.prefix === "stats/installs/") {
          if (req.query.pageToken === "page-2") {
            return {
              items: [
                {
                  name: "stats/installs/installs_com.example.app_202612_overview.csv",
                  updated: "2026-12-11T06:15:02.000Z",
                },
              ],
            } as T;
          }
          return {
            items: [
              {
                name: "stats/installs/installs_com.example.app_202611_overview.csv",
                updated: "2026-12-04T06:15:02.000Z",
              },
            ],
            nextPageToken: "page-2",
          } as T;
        }
        return { items: [] } as T;
      }

      async requestBytes(_req: GoogleRequest): Promise<Uint8Array> {
        return new TextEncoder().encode(
          "Date,Package Name,Daily Device Installs\n2026-12-01,com.example.app,5\n",
        );
      }
    }

    const { dir, cleanup } = tempStore();
    const store = openStore(dir);
    try {
      const client = new ListingClient();
      const result = await syncReports(client, store, {
        bucket: "pubsite_prod_rev_demo",
        apps: ["com.example.app"],
        months: 3,
        now: new Date("2026-12-14T12:00:00Z"),
      });
      expect(result.downloaded).toBe(2);
      expect(result.points).toBe(2);
      const installRequests = client.requests.filter(
        (request) => request.query?.prefix === "stats/installs/",
      );
      expect(installRequests).toHaveLength(2);
      expect(installRequests[1]?.query?.pageToken).toBe("page-2");
    } finally {
      store.close();
      cleanup();
    }
  });
});
