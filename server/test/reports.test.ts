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

const fixturesDir = fileURLToPath(new URL("./fixtures", import.meta.url));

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

  it("maps Installs on active devices and the current install KPIs", () => {
    const csv = [
      "Date,Package Name,Installs on active devices,Current Device Installs,Current User Installs,Total User Installs,Daily Device Upgrades",
      "2026-12-01,com.example.app,1000,42000,45000,5100,15",
    ].join("\n");
    const parsed = parseReportObject(
      "stats/installs/installs_com.example.app_202612_overview.csv",
      new TextEncoder().encode(csv),
      ["com.example.app"],
    );
    const valueOf = (kpi: string): number | undefined =>
      parsed.points.find((point) => point.kpi === kpi)?.value;
    expect(valueOf("active_device_installs")).toBe(1000);
    expect(valueOf("current_device_installs")).toBe(42000);
    expect(valueOf("current_user_installs")).toBe(45000);
    expect(valueOf("total_user_installs")).toBe(5100);
    expect(valueOf("daily_device_upgrades")).toBe(15);
  });

  it("does not warn when the optional legacy event columns are absent", () => {
    const csv = "Date,Package Name,Daily Device Installs\n2026-12-01,com.example.app,42\n";
    const parsed = parseReportObject(
      "stats/installs/installs_com.example.app_202612_overview.csv",
      new TextEncoder().encode(csv),
      ["com.example.app"],
    );
    expect(parsed.warnings.some((warning) => warning.includes("Install events"))).toBe(false);
    expect(parsed.warnings.some((warning) => warning.includes("Uninstall events"))).toBe(false);
  });

  it("sums country rows into overall store listing points and derives conversion", () => {
    const csv = [
      "Date,Package Name,Country,Store listing acquisitions,Store listing visitors,Store listing conversion rate",
      "2026-12-01,com.example.app,US,150,2100,7.14%",
      "2026-12-01,com.example.app,VN,70,1000,7.00%",
    ].join("\r\n");
    const parsed = parseReportObject(
      "stats/store_performance/store_performance_com.example.app_202612_country.csv",
      new TextEncoder().encode(csv),
      ["com.example.app"],
    );
    const overall = parsed.points.filter((point) => Object.keys(point.dims).length === 0);
    const valueOf = (kpi: string): number | undefined =>
      overall.find((point) => point.kpi === kpi)?.value;
    expect(valueOf("store_listing_visitors")).toBe(3100);
    expect(valueOf("store_listing_acquisitions")).toBe(220);
    expect(valueOf("store_listing_conversion_rate")).toBeCloseTo(220 / 3100, 10);
    const usRate = parsed.points.find(
      (point) =>
        point.kpi === "store_listing_conversion_rate" && point.dims.country === "US",
    );
    expect(usRate?.value).toBeCloseTo(0.0714, 10);
  });

  it("does not derive overall store points from the traffic_source file", () => {
    const csv = [
      "Date,Package name,Traffic source,Search term,UTM source,UTM campaign,Store listing acquisitions,Store listing visitors,Store listing conversion rate",
      "2026-12-01,com.example.app,Google Search,crash monitor,,,500,4000,12.50%",
    ].join("\r\n");
    const parsed = parseReportObject(
      "stats/store_performance/store_performance_com.example.app_202612_traffic_source.csv",
      new TextEncoder().encode(csv),
      ["com.example.app"],
    );
    expect(parsed.points.length).toBeGreaterThan(0);
    expect(parsed.points.every((point) => Object.keys(point.dims).length > 0)).toBe(true);
    const rate = parsed.points.find(
      (point) => point.kpi === "store_listing_conversion_rate",
    );
    expect(rate?.value).toBeCloseTo(0.125, 10);
  });

  it("parses subscription rows by country and keeps the product id", () => {
    const csv = [
      "Date,Package Name,Product ID,Country,New Subscriptions,Canceled Subscriptions,Active Subscriptions,Base Plan ID,Offer ID",
      "2026-11-01,com.example.app,premium,US,12,3,400,monthly,base",
      "2026-11-01,com.example.app,premium,VN,5,1,150,monthly,base",
    ].join("\r\n");
    const parsed = parseReportObject(
      "financial-stats/subscriptions/subscriptions_com.example.app_premium_202611_country.csv",
      new TextEncoder().encode(csv),
      ["com.example.app"],
    );
    expect(parsed.points).toContainEqual({
      kpi: "new_subscriptions",
      app: "com.example.app",
      date: "2026-11-01",
      value: 12,
      dims: { country: "US" },
    });
    expect(parsed.subscriptionPoints).toContainEqual({
      app: "com.example.app",
      kpi: "active_subscriptions",
      date: "2026-11-01",
      product: "premium",
      country: "VN",
      value: 150,
    });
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

  it("matches earnings_YYYYMM.zip without a suffix and reads Package ID", () => {
    const csv = [
      "Transaction Date,Transaction Type,Package ID,Merchant Currency,Amount (Merchant Currency)",
      '"Nov 3, 2026",Charge,com.example.app,USD,12.99',
      '"Nov 3, 2026",Google fee,com.example.app,USD,-3.90',
      '"Nov 6, 2026",Charge refund,com.example.app,USD,-12.99',
      '"Nov 8, 2026",Charge,com.example.app,USD,7.50',
    ].join("\r\n");
    const parsed = parseReportObject(
      "earnings/earnings_202611.zip",
      earningsZip(csv),
      ["com.example.app"],
    );
    const overall = parsed.points.filter((point) => Object.keys(point.dims).length === 0);
    const net = overall.filter((point) => point.kpi === "revenue_net");
    const gross = overall.filter((point) => point.kpi === "revenue_gross");
    expect(net.reduce((sum, point) => sum + point.value, 0)).toBeCloseTo(3.6, 10);
    expect(gross.reduce((sum, point) => sum + point.value, 0)).toBeCloseTo(20.49, 10);
    expect(net.map((point) => point.date)).toEqual(["2026-11-03", "2026-11-06", "2026-11-08"]);
    expect(parsed.warnings).toEqual([]);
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
      expect(first.downloaded).toBe(12);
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
      expect(first.coverage).toContainEqual(
        expect.objectContaining({
          app: "com.example.app",
          kpi: "daily_crashes",
          from: "2026-12-01",
          to: "2026-12-07",
        }),
      );
      expect(first.coverage).toContainEqual(
        expect.objectContaining({
          app: "com.example.app",
          kpi: "new_subscriptions",
          from: "2026-11-01",
          to: "2026-11-02",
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

      const crashes = store.readPoints({
        app: "com.example.app",
        kpis: ["daily_crashes"],
        from: "2026-12-01",
        to: "2026-12-07",
      });
      expect(crashes.reduce((sum, point) => sum + point.value, 0)).toBe(325);

      const anrs = store.readPoints({
        app: "com.example.app",
        kpis: ["daily_anrs"],
        from: "2026-12-01",
        to: "2026-12-07",
      });
      expect(anrs.reduce((sum, point) => sum + point.value, 0)).toBe(94);

      const subscriptions = (kpi: string): number =>
        store
          .readPoints({
            app: "com.example.app",
            kpis: [kpi],
            from: "2026-11-01",
            to: "2026-11-30",
          })
          .reduce((sum, point) => sum + point.value, 0);
      expect(subscriptions("new_subscriptions")).toBe(31);
      expect(subscriptions("canceled_subscriptions")).toBe(8);
      expect(subscriptions("active_subscriptions")).toBe(1111);
      const activeUs = store
        .readPoints({
          app: "com.example.app",
          kpis: ["active_subscriptions"],
          from: "2026-11-01",
          to: "2026-11-30",
          dim: "country",
        })
        .filter((point) => point.dims.country === "US")
        .reduce((sum, point) => sum + point.value, 0);
      expect(activeUs).toBe(808);

      const visitors = store.readPoints({
        app: "com.example.app",
        kpis: ["store_listing_visitors"],
        from: "2026-12-01",
        to: "2026-12-05",
      });
      expect(visitors).toHaveLength(5);
      expect(visitors[0]?.value).toBe(3100);

      const conversion = store.readPoints({
        app: "com.example.app",
        kpis: ["store_listing_conversion_rate"],
        from: "2026-12-01",
        to: "2026-12-01",
      });
      expect(conversion[0]?.value).toBeCloseTo(220 / 3100, 10);

      const second = await syncReports(client, store, {
        bucket: "pubsite_prod_rev_demo",
        apps: ["com.example.app"],
        months: 3,
        now,
      });
      expect(second.downloaded).toBe(0);
      expect(second.skipped).toBe(12);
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
      expect(result.downloaded).toBe(6);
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
