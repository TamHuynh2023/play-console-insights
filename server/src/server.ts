import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  KPI_CATALOG,
  REPORTING_DIMENSIONS,
  getKpi,
  type KpiDef,
  type Unit,
} from "./catalog.js";
import type { Config } from "./config.js";
import { formatValue } from "./format.js";
import { PlayApiError, type GoogleClient } from "./http.js";
import { summarize, type KpiPoint, type KpiSummary } from "./kpi.js";
import {
  daysBetween,
  getFreshness,
  latestDataDate,
  listAnomalies,
  parseDate,
  queryKpis,
  searchApps,
  searchIssues,
  shiftDate,
  toDateString,
  type Freshness,
  type Granularity,
} from "./reporting.js";

export type ServerDeps = {
  config: Config;
  client: GoogleClient;
  now?: Date | (() => Date);
};

type KpiBreakdown = {
  value: string;
  summary: KpiSummary;
};

type KpiResult = {
  def: KpiDef;
  summary: KpiSummary;
  series: KpiPoint[];
  breakdown?: KpiBreakdown[];
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function textResult(text: string, structuredContent?: Record<string, unknown>): CallToolResult {
  if (structuredContent === undefined) {
    return { content: [{ type: "text", text }] };
  }
  return { content: [{ type: "text", text }], structuredContent };
}

function errorResult(text: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text }] };
}

async function guard(fn: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof PlayApiError) {
      return errorResult(`${error.message}\nHint: ${error.hint}`);
    }
    return errorResult(error instanceof Error ? error.message : String(error));
  }
}

function resolveApp(app: string | undefined, defaultPackage: string | null): string | null {
  if (app !== undefined && app !== "") {
    return app;
  }
  return defaultPackage;
}

function cell(value: string): string {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}

function formatted(unit: Unit, value: number | null): string {
  return value === null ? "—" : formatValue(unit, value);
}

function formattedDelta(deltaPct: number | null): string {
  if (deltaPct === null) {
    return "—";
  }
  const sign = deltaPct > 0 ? "+" : "";
  return `${sign}${deltaPct.toFixed(1)}%`;
}

function dimensionsLabel(dims: Record<string, string>): string {
  const entries = Object.entries(dims);
  if (entries.length === 0) {
    return "—";
  }
  return entries.map(([key, value]) => `${key}=${value}`).join(", ");
}

function inRange(points: KpiPoint[], from: string, to: string): KpiPoint[] {
  return points.filter((point) => {
    const day = point.date.slice(0, 10);
    return day >= from && day <= to;
  });
}

function summarizeBreakdown(
  def: KpiDef,
  dimension: string,
  current: KpiPoint[],
  previous: KpiPoint[],
): KpiBreakdown[] {
  const slices = new Map<
    string,
    { current: KpiPoint[]; previous: KpiPoint[]; users: number }
  >();

  const sliceFor = (value: string): { current: KpiPoint[]; previous: KpiPoint[]; users: number } => {
    const existing = slices.get(value);
    if (existing !== undefined) {
      return existing;
    }
    const created = { current: [], previous: [], users: 0 };
    slices.set(value, created);
    return created;
  };

  for (const point of current) {
    const value = point.dims[dimension];
    if (value === undefined) {
      continue;
    }
    const slice = sliceFor(value);
    slice.current.push({ ...point, dims: {} });
    slice.users += point.users ?? 0;
  }
  for (const point of previous) {
    const value = point.dims[dimension];
    if (value === undefined) {
      continue;
    }
    sliceFor(value).previous.push({ ...point, dims: {} });
  }

  return [...slices.entries()]
    .sort((left, right) => {
      const byUsers = right[1].users - left[1].users;
      return byUsers !== 0 ? byUsers : left[0].localeCompare(right[0]);
    })
    .slice(0, 10)
    .map(([value, slice]) => ({
      value,
      summary: summarize(def, slice.current, slice.previous),
    }));
}

function renderKpiQueryText(
  app: string,
  from: string,
  to: string,
  granularity: Granularity,
  breakdown: string | undefined,
  freshness: Record<string, string | null>,
  results: KpiResult[],
  clampedTo: string | null,
): string {
  const lines: string[] = [
    `# Vitals KPIs for ${app}`,
    "",
    `${from} to ${to} (${granularity})`,
  ];
  if (clampedTo !== null) {
    lines.push(`Clamped to ${clampedTo} by data freshness.`);
  }
  const freshnessParts = Object.entries(freshness).map(
    ([metricSet, date]) => `${metricSet}: ${date ?? "unknown"}`,
  );
  if (freshnessParts.length > 0) {
    lines.push(`Freshness (latest end date): ${freshnessParts.join(", ")}`);
  }
  lines.push(
    "",
    "| KPI | Latest | Average | Previous | Δ | Trend | Status | Threshold |",
    "| --- | ---: | ---: | ---: | ---: | --- | --- | ---: |",
  );
  for (const result of results) {
    const { def, summary } = result;
    lines.push(
      `| ${cell(def.label)} | ${formatted(def.unit, summary.latest)} | ${formatted(
        def.unit,
        summary.average,
      )} | ${formatted(def.unit, summary.previousAverage)} | ${formattedDelta(
        summary.deltaPct,
      )} | ${summary.trend} | ${summary.status} | ${formatted(
        def.unit,
        summary.threshold,
      )} |`,
    );
  }

  for (const result of results) {
    const { def, series } = result;
    lines.push("", `## ${def.label} (${def.id})`, "");
    if (breakdown !== undefined && result.breakdown !== undefined) {
      lines.push(
        `| ${breakdown} | Average | Δ | Status |`,
        "| --- | ---: | ---: | --- |",
      );
      for (const entry of result.breakdown) {
        lines.push(
          `| ${cell(entry.value)} | ${formatted(def.unit, entry.summary.average)} | ${formattedDelta(
            entry.summary.deltaPct,
          )} | ${entry.summary.status} |`,
        );
      }
      lines.push("");
    }
    const points = series.slice(-14);
    if (points.length === 0) {
      lines.push("No data.");
      continue;
    }
    lines.push("| Date | Value | Users | Dimensions |", "| --- | ---: | ---: | --- |");
    for (const point of points) {
      lines.push(
        `| ${point.date} | ${formatValue(def.unit, point.value)} | ${formatted(
          "count",
          point.users ?? null,
        )} | ${cell(dimensionsLabel(point.dims))} |`,
      );
    }
  }
  return lines.join("\n");
}

export function createServer({ config, client, now }: ServerDeps): McpServer {
  const server = new McpServer({ name: "play-insights", version: "0.1.0" });
  const clock = typeof now === "function" ? now : () => now ?? new Date();

  server.registerTool(
    "apps_list",
    {
      title: "List Play apps",
      description: "List the Google Play apps the configured service account can access.",
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      guard(async () => {
        const apps = await searchApps(client);
        const lines = ["# Apps", "", "| Package | Name |", "| --- | --- |"];
        for (const app of apps) {
          lines.push(`| ${cell(app.packageName)} | ${cell(app.displayName)} |`);
        }
        if (apps.length === 0) {
          lines.push("", "No apps found.");
        }
        return textResult(lines.join("\n"), { apps });
      }),
  );

  server.registerTool(
    "kpi_catalog",
    {
      title: "KPI catalog",
      description: "List the Android vitals KPIs this server can query.",
      inputSchema: { source: z.enum(["reporting"]).optional() },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      guard(async () => {
        const catalog =
          args.source === "reporting"
            ? KPI_CATALOG.filter((def) => def.source === args.source)
            : [...KPI_CATALOG];
        const entries = catalog.map((def) => ({
          id: def.id,
          label: def.label,
          unit: def.unit,
          granularities: def.granularities,
          threshold: def.badBehaviorThreshold ?? null,
          description: def.description,
        }));
        const lines = [
          "# KPI catalog",
          "",
          "| ID | Label | Unit | Granularities | Threshold | Description |",
          "| --- | --- | --- | --- | --- | --- |",
        ];
        for (const def of entries) {
          lines.push(
            `| ${def.id} | ${cell(def.label)} | ${def.unit} | ${def.granularities.join(", ")} | ${
              def.threshold === null ? "—" : String(def.threshold)
            } | ${cell(def.description)} |`,
          );
        }
        return textResult(lines.join("\n"), { kpis: entries });
      }),
  );

  server.registerTool(
    "kpi_query",
    {
      title: "Query vitals KPIs",
      description:
        "Query Android vitals KPIs for an app, with period comparison and threshold status.",
      inputSchema: {
        app: z.string().optional(),
        kpis: z.array(z.string()).min(1).max(10),
        from: z.string().regex(DATE_PATTERN).optional(),
        to: z.string().regex(DATE_PATTERN).optional(),
        granularity: z.enum(["daily", "hourly"]).default("daily"),
        breakdown: z.enum(REPORTING_DIMENSIONS).optional(),
        filter: z.object({}).catchall(z.string()).optional(),
        compare: z.boolean().default(true),
        cohort: z.enum(["OS_PUBLIC", "APP_TESTERS"]).default("OS_PUBLIC"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      guard(async () => {
        const app = resolveApp(args.app, config.defaultPackage);
        if (app === null) {
          return errorResult(
            "No app given. Pass app or set the default package (PLAY_INSIGHTS_DEFAULT_PACKAGE).",
          );
        }

        const granularity: Granularity = args.granularity === "hourly" ? "hourly" : "daily";
        const compare = args.compare !== false;
        const cohort = args.cohort === "APP_TESTERS" ? "APP_TESTERS" : "OS_PUBLIC";

        let defs: KpiDef[];
        try {
          defs = args.kpis.map((id) => getKpi(id));
        } catch (error) {
          return errorResult(error instanceof Error ? error.message : String(error));
        }

        for (const def of defs) {
          if (!def.granularities.includes(granularity)) {
            return errorResult(
              `KPI "${def.id}" does not support ${granularity} granularity. Allowed: ${def.granularities.join(
                ", ",
              )}.`,
            );
          }
        }

        const metricSets = Array.from(new Set(defs.map((def) => def.metricSet)));
        const freshnessByMetricSet: Record<string, Freshness> = {};
        const cutoffs: string[] = [];
        for (const metricSet of metricSets) {
          const freshness = await getFreshness(client, app, metricSet);
          freshnessByMetricSet[metricSet] = freshness;
          const cutoff = latestDataDate(freshness, granularity);
          if (cutoff !== null) {
            cutoffs.push(cutoff);
          }
        }
        const freshnessCutoff =
          cutoffs.length === 0
            ? null
            : cutoffs.reduce((left, right) => (left < right ? left : right));
        const today = toDateString(clock());
        const requestedTo = args.to ?? freshnessCutoff ?? today;
        const effectiveTo =
          freshnessCutoff !== null && requestedTo > freshnessCutoff
            ? freshnessCutoff
            : requestedTo;
        const effectiveFrom = args.from ?? shiftDate(effectiveTo, -27);
        try {
          parseDate(effectiveFrom);
          parseDate(effectiveTo);
        } catch (error) {
          return errorResult(error instanceof Error ? error.message : String(error));
        }
        if (effectiveFrom > effectiveTo) {
          return errorResult(`from (${effectiveFrom}) must be on or before to (${effectiveTo}).`);
        }

        const current = inRange(
          await queryKpis(client, {
            app,
            kpis: defs,
            from: effectiveFrom,
            to: effectiveTo,
            granularity,
            breakdown: args.breakdown,
            filter: args.filter,
            cohort,
          }),
          effectiveFrom,
          effectiveTo,
        );

        let previous: KpiPoint[] = [];
        if (compare) {
          const length = daysBetween(effectiveFrom, effectiveTo) + 1;
          const previousTo = shiftDate(effectiveFrom, -1);
          const previousFrom = shiftDate(previousTo, -(length - 1));
          previous = inRange(
            await queryKpis(client, {
              app,
              kpis: defs,
              from: previousFrom,
              to: previousTo,
              granularity,
              breakdown: args.breakdown,
              filter: args.filter,
              cohort,
            }),
            previousFrom,
            previousTo,
          );
        }

        const results: KpiResult[] = defs.map((def) => {
          const currentSeries = current.filter((point) => point.kpi === def.id);
          const series = [...currentSeries].sort((left, right) =>
            left.date.localeCompare(right.date),
          );
          const previousSeries = previous.filter((point) => point.kpi === def.id);
          const result: KpiResult = {
            def,
            summary: summarize(def, series, previousSeries),
            series,
          };
          if (args.breakdown !== undefined) {
            result.breakdown = summarizeBreakdown(
              def,
              args.breakdown,
              currentSeries,
              previousSeries,
            );
          }
          return result;
        });

        const freshnessOutput: Record<string, string | null> = {};
        for (const metricSet of metricSets) {
          const freshness = freshnessByMetricSet[metricSet];
          freshnessOutput[metricSet] =
            granularity === "daily" ? freshness?.DAILY ?? null : freshness?.HOURLY ?? null;
        }
        const clampedTo = args.to !== undefined && effectiveTo !== args.to ? effectiveTo : null;
        const output: Record<string, unknown> = {
          app,
          from: effectiveFrom,
          to: effectiveTo,
          granularity,
          freshness: freshnessOutput,
          kpis: results.map((result) => {
            if (args.breakdown === undefined) {
              return { summary: result.summary, series: result.series };
            }
            return {
              summary: result.summary,
              series: result.series,
              breakdown: result.breakdown ?? [],
            };
          }),
        };
        if (clampedTo !== null) {
          output.clampedTo = clampedTo;
        }

        return textResult(
          renderKpiQueryText(
            app,
            effectiveFrom,
            effectiveTo,
            granularity,
            args.breakdown,
            freshnessOutput,
            results,
            clampedTo,
          ),
          output,
        );
      }),
  );

  server.registerTool(
    "vitals_anomalies",
    {
      title: "Vitals anomalies",
      description: "List Android vitals anomalies detected for an app.",
      inputSchema: {
        app: z.string().optional(),
        from: z.string().regex(DATE_PATTERN).optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      guard(async () => {
        const app = resolveApp(args.app, config.defaultPackage);
        if (app === null) {
          return errorResult(
            "No app given. Pass app or set the default package (PLAY_INSIGHTS_DEFAULT_PACKAGE).",
          );
        }
        const today = toDateString(clock());
        const from = args.from ?? shiftDate(today, -28);
        const anomalies = await listAnomalies(client, app, { from, pageSize: 100 });

        const lines = [`# Vitals anomalies for ${app}`, "", `Since ${from}.`];
        if (anomalies.length === 0) {
          lines.push("", "No anomalies found.");
        } else {
          lines.push("");
          for (const anomaly of anomalies) {
            const def = KPI_CATALOG.find(
              (kpi) => kpi.metricSet === anomaly.metricSet && kpi.apiMetric === anomaly.metric,
            );
            const value =
              def === undefined ? String(anomaly.value) : formatValue(def.unit, anomaly.value);
            const period =
              anomaly.end === "" ? anomaly.start : `${anomaly.start} to ${anomaly.end}`;
            lines.push(
              `- ${anomaly.metricSet} · ${anomaly.metric} = ${value} · ${period} · ${dimensionsLabel(
                anomaly.dims,
              )}`,
            );
          }
        }
        return textResult(lines.join("\n"), { app, from, anomalies });
      }),
  );

  server.registerTool(
    "vitals_top_issues",
    {
      title: "Top vitals issues",
      description:
        "List the top error issues in Android vitals by affected users or report count.",
      inputSchema: {
        app: z.string().optional(),
        from: z.string().regex(DATE_PATTERN).optional(),
        to: z.string().regex(DATE_PATTERN).optional(),
        type: z.enum(["CRASH", "ANR"]).optional(),
        orderBy: z.enum(["users", "reports"]).default("users"),
        limit: z.number().int().min(1).max(50).default(10),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      guard(async () => {
        const app = resolveApp(args.app, config.defaultPackage);
        if (app === null) {
          return errorResult(
            "No app given. Pass app or set the default package (PLAY_INSIGHTS_DEFAULT_PACKAGE).",
          );
        }
        const to = args.to ?? toDateString(clock());
        const from = args.from ?? shiftDate(to, -7);
        try {
          parseDate(from);
          parseDate(to);
        } catch (error) {
          return errorResult(error instanceof Error ? error.message : String(error));
        }
        if (from > to) {
          return errorResult(`from (${from}) must be on or before to (${to}).`);
        }
        const orderBy = args.orderBy === "reports" ? "reports" : "users";
        const limit = args.limit ?? 10;
        const issues = await searchIssues(client, app, {
          from,
          to,
          type: args.type,
          orderBy,
          limit,
        });

        const lines = [
          `# Top vitals issues for ${app}`,
          "",
          `${from} to ${to}, ordered by ${orderBy}.`,
          "",
          "| # | Type | Cause | Location | Users | Reports | Versions | Link |",
          "| ---: | --- | --- | --- | ---: | ---: | --- | --- |",
        ];
        issues.forEach((issue, index) => {
          const versions =
            issue.firstVersion === null && issue.lastVersion === null
              ? "—"
              : `${issue.firstVersion ?? "?"}–${issue.lastVersion ?? "?"}`;
          const link = issue.uri === null ? "—" : `[Play Console](${issue.uri})`;
          lines.push(
            `| ${index + 1} | ${issue.type} | ${cell(issue.cause)} | ${cell(
              issue.location,
            )} | ${formatValue("count", issue.distinctUsers)} | ${formatValue(
              "count",
              issue.errorReportCount,
            )} | ${versions} | ${link} |`,
          );
        });
        if (issues.length === 0) {
          lines.push("", "No issues found.");
        }
        return textResult(lines.join("\n"), { app, from, to, issues });
      }),
  );

  return server;
}
