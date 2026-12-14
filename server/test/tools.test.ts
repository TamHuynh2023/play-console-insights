import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { FixtureClient } from "../src/http.js";
import { createServer } from "../src/server.js";

const fixturesDir = fileURLToPath(
  new URL("../../plugins/play-console-insights/server/fixtures", import.meta.url),
);

type Harness = {
  client: Client;
  close: () => Promise<void>;
};

async function harness(env: Record<string, string> = {}): Promise<Harness> {
  const config = loadConfig({ PCI_FIXTURES: fixturesDir, ...env });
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
    summary: { kpi: string; status: string; trend: string };
    series: unknown[];
    breakdown?: Array<{
      value: string;
      summary: { status: string; average: number | null; deltaPct: number | null };
    }>;
  }>;
};

describe("play-console-insights tools", () => {
  it("registers every tool as read-only and open-world", async () => {
    const { client, close } = await harness();
    try {
      const listing = await client.listTools();
      expect(listing.tools.map((tool) => tool.name).sort()).toEqual([
        "apps_list",
        "kpi_catalog",
        "kpi_query",
        "vitals_anomalies",
        "vitals_top_issues",
      ]);
      for (const tool of listing.tools) {
        expect(tool.annotations).toMatchObject({
          readOnlyHint: true,
          openWorldHint: true,
        });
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
});
