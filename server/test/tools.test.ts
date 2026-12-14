import { describe, expect, it } from "vitest";
import { createHarness, textOf } from "./harness.js";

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
      latest?: number | null;
      rolling28d?: number | null;
      threshold?: number | null;
      average?: number | null;
      previousAverage?: number | null;
      delta?: number | null;
    };
    series: Array<{ date: string; value: number; currency?: string }>;
    message?: string;
    breakdown?: Array<{
      value: string;
      summary: {
        status: string;
        average: number | null;
        deltaPct: number | null;
        threshold?: number | null;
      };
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
    const { listTools, close } = await createHarness();
    try {
      const listing = await listTools();
      expect(listing.map((tool) => tool.name).sort()).toEqual([
        "apps_list",
        "kpi_catalog",
        "kpi_query",
        "release_status",
        "reports_sync",
        "review_reply",
        "reviews_list",
        "reviews_summary",
        "rollout_update",
        "vitals_anomalies",
        "vitals_top_issues",
      ]);
      const writeTools = new Set(["review_reply", "rollout_update"]);
      for (const tool of listing) {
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
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("apps_list", {});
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
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("kpi_query", {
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

  it("uses Google's 28-day value for status when it is present", async () => {
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("kpi_query", {
        app: "com.example.rolling",
        kpis: ["user_perceived_crash_rate"],
      });
      expect(result.isError).toBeFalsy();
      const structured = result.structuredContent as KpiQueryStructured;
      const summary = structured.kpis[0]?.summary;
      expect(summary?.latest).toBeCloseTo(0.01, 10);
      expect(summary?.rolling28d).toBeCloseTo(0.0112, 10);
      expect(summary?.status).toBe("over_threshold");
      expect(textOf(result)).toContain("28-day (Google)");
    } finally {
      await close();
    }
  });

  it("uses the 8% per-device threshold for deviceModel slices", async () => {
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("kpi_query", {
        app: "com.example.device",
        kpis: ["user_perceived_crash_rate"],
        breakdown: "deviceModel",
      });
      expect(result.isError).toBeFalsy();
      const structured = result.structuredContent as KpiQueryStructured;
      const slice = structured.kpis[0]?.breakdown?.[0];
      expect(slice?.value).toBe("Pixel 7");
      expect(slice?.summary.threshold).toBe(0.08);
      expect(slice?.summary.average).toBeCloseTo(0.05, 10);
      expect(slice?.summary.status).toBe("ok");
    } finally {
      await close();
    }
  });

  it("clamps an explicit future to date and reports clampedTo", async () => {
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("kpi_query", {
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
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("kpi_query", {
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
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("kpi_query", {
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
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("kpi_query", {
        kpis: ["user_perceived_crash_rate"],
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("default package");
    } finally {
      await close();
    }
  });

  it("rejects a KPI that does not support hourly granularity", async () => {
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("kpi_query", {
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
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("vitals_top_issues", {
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
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("vitals_anomalies", {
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
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("reports_sync", {});
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("Reports bucket");
    } finally {
      await close();
    }
  });

  it("asks for reports_sync when a report KPI has no stored points", async () => {
    const { callTool, close } = await createHarness({
      CLAUDE_PLUGIN_OPTION_REPORTS_BUCKET: "pubsite_prod_rev_demo",
    });
    try {
      const result = await callTool("kpi_query", {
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
    const { callTool, close } = await createHarness({
      CLAUDE_PLUGIN_OPTION_REPORTS_BUCKET: "pubsite_prod_rev_demo",
    });
    try {
      const sync = await callTool("reports_sync", {
        app: "com.example.app",
        months: 3,
      });
      expect(sync.isError).toBeFalsy();
      const syncData = sync.structuredContent as SyncData;
      expect(syncData.downloaded).toBe(12);
      expect(syncData.apps).toEqual(["com.example.app"]);
      expect(textOf(sync)).toContain("| App | KPI | From | To | Points |");

      const second = await callTool("reports_sync", {
        app: "com.example.app",
        months: 3,
      });
      expect((second.structuredContent as SyncData).skipped).toBe(12);

      const installs = await callTool("kpi_query", {
        app: "com.example.app",
        kpis: ["daily_user_installs"],
        from: "2026-11-01",
        to: "2026-12-07",
      });
      expect(installs.isError).toBeFalsy();
      const installsData = installs.structuredContent as KpiQueryStructured;
      expect(installsData.kpis[0]?.summary.total).toBe(1871);
      expect(textOf(installs)).toContain("1,871");

      const revenue = await callTool("kpi_query", {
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

  it("queries crashes and subscriptions KPIs after a sync", async () => {
    const { callTool, close } = await createHarness({
      CLAUDE_PLUGIN_OPTION_REPORTS_BUCKET: "pubsite_prod_rev_demo",
    });
    try {
      await callTool("reports_sync", { app: "com.example.app", months: 3 });

      const crashes = await callTool("kpi_query", {
        app: "com.example.app",
        kpis: ["daily_crashes", "daily_anrs"],
        from: "2026-12-01",
        to: "2026-12-07",
      });
      expect(crashes.isError).toBeFalsy();
      const crashData = crashes.structuredContent as KpiQueryStructured;
      expect(crashData.kpis[0]?.summary.total).toBe(325);
      expect(crashData.kpis[1]?.summary.total).toBe(94);

      const subscriptions = await callTool("kpi_query", {
        app: "com.example.app",
        kpis: ["new_subscriptions", "canceled_subscriptions", "active_subscriptions"],
        from: "2026-11-01",
        to: "2026-11-30",
      });
      expect(subscriptions.isError).toBeFalsy();
      const subscriptionData = subscriptions.structuredContent as KpiQueryStructured;
      expect(subscriptionData.kpis[0]?.summary.total).toBe(31);
      expect(subscriptionData.kpis[1]?.summary.total).toBe(8);
      expect(subscriptionData.kpis[2]?.summary.total).toBeNull();
      expect(subscriptionData.kpis[2]?.summary.latest).toBe(561);
    } finally {
      await close();
    }
  });

  it("reports stock KPIs as levels with no total and a latest-to-latest delta", async () => {
    const { callTool, close } = await createHarness({
      CLAUDE_PLUGIN_OPTION_REPORTS_BUCKET: "pubsite_prod_rev_demo",
    });
    try {
      await callTool("reports_sync", { app: "com.example.app", months: 3 });
      const result = await callTool("kpi_query", {
        app: "com.example.app",
        kpis: ["active_device_installs"],
        from: "2026-11-08",
        to: "2026-12-07",
      });
      expect(result.isError).toBeFalsy();
      const summary = (result.structuredContent as KpiQueryStructured).kpis[0]?.summary;
      expect(summary?.total).toBeNull();
      expect(summary?.latest).toBe(47300);
      expect(summary?.previousAverage).toBeCloseTo(42228.5714285714, 8);
      expect(summary?.delta).toBe(4600);
      expect(summary?.trend).toBe("better");
      const text = textOf(result);
      expect(text).toContain("| Total |");
      const levelRow = text
        .split("\n")
        .find((line) => line.startsWith("| Active device installs |"));
      expect(levelRow).toContain("| — |");
    } finally {
      await close();
    }
  });

  it("clamps each KPI to its own freshness instead of the stalest one", async () => {
    const { callTool, close } = await createHarness({
      CLAUDE_PLUGIN_OPTION_REPORTS_BUCKET: "pubsite_prod_rev_demo",
    });
    try {
      await callTool("reports_sync", { app: "com.example.app", months: 3 });

      const result = await callTool("kpi_query", {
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
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("kpi_query", {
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

  it("shows each KPI's aggregation in the catalog", async () => {
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("kpi_catalog", { source: "gcs_stats" });
      expect(result.isError).toBeFalsy();
      const text = textOf(result);
      expect(text).toContain("| Aggregation |");
      const activeRow = text
        .split("\n")
        .find((line) => line.startsWith("| active_device_installs |"));
      expect(activeRow).toContain("| count | level |");
      const structured = result.structuredContent as {
        kpis: Array<{ id: string; aggregation: string }>;
      };
      expect(
        structured.kpis.find((kpi) => kpi.id === "active_device_installs")?.aggregation,
      ).toBe("level");
    } finally {
      await close();
    }
  });

  it("lists report KPIs with their source and dimensions", async () => {
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("kpi_catalog", { source: "gcs_finance" });
      expect(result.isError).toBeFalsy();
      expect(textOf(result)).toContain("revenue_net");
      expect(textOf(result)).toContain("gcs_finance");
      expect(textOf(result)).toContain("country");
    } finally {
      await close();
    }
  });
});
