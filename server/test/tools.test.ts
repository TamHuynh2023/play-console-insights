import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { FixtureClient } from "../src/http.js";
import { createServer } from "../src/server.js";

const fixturesDir = fileURLToPath(new URL("./fixtures", import.meta.url));

type Harness = {
  client: Client;
  close: () => Promise<void>;
};

async function harness(env: Record<string, string> = {}): Promise<Harness> {
  const dataDir = mkdtempSync(path.join(tmpdir(), "pci-tools-"));
  const config = loadConfig({ PCI_FIXTURES: fixturesDir, PCI_DATA_DIR: dataDir, ...env });
  const server = createServer({
    config,
    client: new FixtureClient(fixturesDir),
    now: new Date("2026-12-14T12:00:00Z"),
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "play-console-insights-test", version: "1.0.0" });
  await client.connect(clientTransport);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<CallToolResult> {
  return (await client.callTool({ name, arguments: args })) as CallToolResult;
}

function textOf(result: CallToolResult): string {
  return result.content
    .filter((block): block is { type: "text"; text: string } => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

type KpiQueryStructured = {
  app: string;
  from: string;
  to: string;
  granularity: string;
  freshness: Record<string, string | null>;
  kpis: Array<{
    from: string;
    to: string;
    clampedTo: string | null;
    summary: {
      kpi: string;
      status: string;
      trend: string;
      total: number | null;
    };
    series: Array<{ date: string; value: number; currency?: string }>;
    message?: string;
    breakdown?: Array<{
      value: string;
      summary: { status: string; average: number | null; deltaPct: number | null };
    }>;
  }>;
};

type SyncData = {
  downloaded: number;
  skipped: number;
  points: number;
  warnings: string[];
  apps: string[];
  coverage: Array<{ app: string; kpi: string; from: string; to: string; points: number }>;
};

describe("play-console-insights tools", () => {
  it("registers every tool with the right annotations", async () => {
    const { client, close } = await harness();
    try {
      const listing = await client.listTools();
      expect(listing.tools.map((tool) => tool.name).sort()).toEqual([
        "apps_list",
        "kpi_catalog",
        "kpi_query",
        "release_status",
        "release_watch_clear",
        "release_watch_set",
        "reports_sync",
        "review_reply",
        "reviews_list",
        "reviews_summary",
        "rollout_update",
        "vitals_anomalies",
        "vitals_top_issues",
      ]);
      const writeTools = new Set(["review_reply", "rollout_update"]);
      for (const tool of listing.tools) {
        if (writeTools.has(tool.name)) {
          expect(tool.annotations).toMatchObject({
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: true,
          });
        } else {
          expect(tool.annotations).toMatchObject({
            readOnlyHint: true,
            openWorldHint: true,
          });
        }
      }
    } finally {
      await close();
    }
  });

  it("lists apps from fixtures", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "apps_list", {});
      expect(result.isError).toBeFalsy();
      expect(textOf(result)).toContain("com.example.app");
      const structured = result.structuredContent as {
        apps: Array<{ packageName: string; displayName: string }>;
      };
      expect(structured.apps).toEqual([
        { packageName: "com.example.app", displayName: "Example App" },
      ]);
    } finally {
      await close();
    }
  });

  it("shows user_perceived_crash_rate over_threshold for the default period", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "kpi_query", {
        app: "com.example.app",
        kpis: ["user_perceived_crash_rate"],
      });
      expect(result.isError).toBeFalsy();
      expect(textOf(result)).toContain("over_threshold");
      const structured = result.structuredContent as KpiQueryStructured;
      expect(structured.app).toBe("com.example.app");
      expect(structured.from).toBe("2026-11-14");
      expect(structured.to).toBe("2026-12-11");
      expect(structured.freshness).toEqual({ crashRateMetricSet: "2026-12-12" });
      expect(structured.kpis[0]?.summary.kpi).toBe("user_perceived_crash_rate");
      expect(structured.kpis[0]?.summary.status).toBe("over_threshold");
      expect(structured.kpis[0]?.summary.trend).toBe("worse");
      expect(structured.kpis[0]?.series).toHaveLength(28);
    } finally {
      await close();
    }
  });

  it("clamps an explicit future to date and reports clampedTo", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "kpi_query", {
        app: "com.example.app",
        kpis: ["user_perceived_crash_rate"],
        from: "2026-12-05",
        to: "2027-01-31",
      });
      const structured = result.structuredContent as KpiQueryStructured & { clampedTo?: string };
      expect(structured.to).toBe("2026-12-11");
      expect(structured.clampedTo).toBe("2026-12-11");
    } finally {
      await close();
    }
  });

  it("summarizes versionCode breakdown slices for a breakdown query", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "kpi_query", {
        app: "com.example.breakdown",
        kpis: ["user_perceived_crash_rate"],
        breakdown: "versionCode",
      });
      expect(result.isError).toBeFalsy();
      const structured = result.structuredContent as KpiQueryStructured;
      expect(structured.kpis[0]?.summary.status).toBe("no_data");
      const breakdown = structured.kpis[0]?.breakdown;
      expect(breakdown).toHaveLength(2);
      expect(breakdown?.[0]?.value).toBe("1252");
      expect(breakdown?.[0]?.summary.status).toBe("over_threshold");
      expect(breakdown?.[1]?.value).toBe("1240");
      expect(breakdown?.[1]?.summary.status).toBe("ok");
      expect(textOf(result)).toContain("| versionCode | Average | Δ | Status |");
    } finally {
      await close();
    }
  });

  it("returns an error listing valid ids for an unknown KPI", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "kpi_query", {
        app: "com.example.app",
        kpis: ["not_a_kpi"],
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("user_perceived_crash_rate");
    } finally {
      await close();
    }
  });

  it("errors when no app is passed and no default package is set", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "kpi_query", {
        kpis: ["user_perceived_crash_rate"],
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("default package");
    } finally {
      await close();
    }
  });

  it("rejects a KPI that does not support hourly granularity", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "kpi_query", {
        app: "com.example.app",
        kpis: ["slow_start_rate"],
        granularity: "hourly",
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("Allowed: daily");
    } finally {
      await close();
    }
  });

  it("returns the three fixture error issues", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "vitals_top_issues", {
        app: "com.example.app",
      });
      expect(result.isError).toBeFalsy();
      const structured = result.structuredContent as {
        issues: Array<{ type: string; distinctUsers: number }>;
      };
      expect(structured.issues).toHaveLength(3);
      expect(structured.issues.map((issue) => issue.type).sort()).toEqual([
        "ANR",
        "CRASH",
        "CRASH",
      ]);
      expect(structured.issues[0]?.distinctUsers).toBe(4820);
    } finally {
      await close();
    }
  });

  it("returns the fixture anomaly with formatted text", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "vitals_anomalies", {
        app: "com.example.app",
      });
      expect(result.isError).toBeFalsy();
      const structured = result.structuredContent as {
        anomalies: Array<{ metric: string; value: number }>;
      };
      expect(structured.anomalies).toHaveLength(1);
      expect(structured.anomalies[0]).toMatchObject({
        metric: "userPerceivedCrashRate",
        value: 0.0122,
      });
      expect(textOf(result)).toContain("1.22%");
    } finally {
      await close();
    }
  });

  it("shows the reports_sync hint when no bucket is configured", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "reports_sync", {});
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("Reports bucket");
    } finally {
      await close();
    }
  });

  it("asks for reports_sync when a report KPI has no stored points", async () => {
    const { client, close } = await harness({ PCI_GCS_BUCKET: "pubsite_prod_rev_demo" });
    try {
      const result = await callTool(client, "kpi_query", {
        app: "com.example.app",
        kpis: ["daily_user_installs"],
      });
      expect(result.isError).toBeFalsy();
      expect(textOf(result)).toContain("reports_sync");
      const structured = result.structuredContent as KpiQueryStructured;
      expect(structured.kpis[0]?.summary.status).toBe("no_data");
      expect(structured.kpis[0]?.message).toContain("reports_sync");
    } finally {
      await close();
    }
  });

  it("syncs reports and queries installs and revenue totals", async () => {
    const { client, close } = await harness({ PCI_GCS_BUCKET: "pubsite_prod_rev_demo" });
    try {
      const sync = await callTool(client, "reports_sync", {
        app: "com.example.app",
        months: 3,
      });
      expect(sync.isError).toBeFalsy();
      const syncData = sync.structuredContent as SyncData;
      expect(syncData.downloaded).toBe(9);
      expect(syncData.apps).toEqual(["com.example.app"]);
      expect(textOf(sync)).toContain("| App | KPI | From | To | Points |");

      const second = await callTool(client, "reports_sync", {
        app: "com.example.app",
        months: 3,
      });
      expect((second.structuredContent as SyncData).skipped).toBe(9);

      const installs = await callTool(client, "kpi_query", {
        app: "com.example.app",
        kpis: ["daily_user_installs"],
        from: "2026-11-01",
        to: "2026-12-07",
      });
      expect(installs.isError).toBeFalsy();
      const installsData = installs.structuredContent as KpiQueryStructured;
      expect(installsData.kpis[0]?.summary.total).toBe(1871);
      expect(textOf(installs)).toContain("1,871");

      const revenue = await callTool(client, "kpi_query", {
        app: "com.example.app",
        kpis: ["revenue_net"],
        from: "2026-11-01",
        to: "2026-11-30",
      });
      expect(revenue.isError).toBeFalsy();
      const revenueData = revenue.structuredContent as KpiQueryStructured;
      expect(revenueData.kpis[0]?.summary.total).toBeCloseTo(5.25, 10);
      expect(revenueData.kpis[0]?.series[0]?.currency).toBe("USD");
      expect(textOf(revenue)).toContain("5.25 USD");
    } finally {
      await close();
    }
  });

  it("clamps each KPI to its own freshness instead of the stalest one", async () => {
    const { client, close } = await harness({ PCI_GCS_BUCKET: "pubsite_prod_rev_demo" });
    try {
      await callTool(client, "reports_sync", { app: "com.example.app", months: 3 });

      const result = await callTool(client, "kpi_query", {
        app: "com.example.app",
        kpis: ["daily_user_installs", "revenue_net"],
        to: "2026-12-10",
      });
      expect(result.isError).toBeFalsy();
      const structured = result.structuredContent as KpiQueryStructured;
      const installs = structured.kpis[0];
      const revenue = structured.kpis[1];
      expect(installs?.from).toBe("2026-11-10");
      expect(installs?.to).toBe("2026-12-07");
      expect(installs?.clampedTo).toBe("2026-12-07");
      expect(revenue?.from).toBe("2026-10-13");
      expect(revenue?.to).toBe("2026-11-09");
      expect(revenue?.clampedTo).toBe("2026-11-09");
      expect(installs?.summary.total).toBeGreaterThan(0);
      expect(revenue?.summary.total).toBeCloseTo(5.25, 10);

      const text = textOf(result);
      expect(text).toContain("2026-11-13 to 2026-12-10");
      expect(text).toContain("Clamped to 2026-12-07");
      expect(text).toContain("Clamped to 2026-11-09");
    } finally {
      await close();
    }
  });

  it("rejects a breakdown a KPI does not support", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "kpi_query", {
        app: "com.example.app",
        kpis: ["daily_user_installs"],
        breakdown: "versionCode",
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("does not support breakdown");
    } finally {
      await close();
    }
  });

  it("lists report KPIs with their source and dimensions", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "kpi_catalog", { source: "gcs_finance" });
      expect(result.isError).toBeFalsy();
      expect(textOf(result)).toContain("revenue_net");
      expect(textOf(result)).toContain("gcs_finance");
      expect(textOf(result)).toContain("country");
    } finally {
      await close();
    }
  });
});
