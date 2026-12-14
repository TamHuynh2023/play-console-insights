import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  BREAKDOWN_DIMENSIONS,
  KPI_CATALOG,
  getKpi,
  type KpiDef,
  type Unit,
} from "./catalog.js";
import { resolveDataDir, type Config } from "./config.js";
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
import type { Store } from "./store.js";

// why: a dynamic import lets esbuild split the MCP SDK so no output file reaches the 256 KiB limit.
const { McpServer: McpServerClass } = await import(
  "@modelcontextprotocol/sdk/server/mcp.js"
);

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
  from: string;
  to: string;
  clampedTo: string | null;
  breakdown?: KpiBreakdown[];
  message?: string;
};

type KpiRange = {
  from: string;
  to: string;
  clampedTo: string | null;
};

type KpiGroup = {
  defs: KpiDef[];
  from: string;
  to: string;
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

function formatted(unit: Unit, value: number | null, currency?: string | null): string {
  return value === null ? "—" : formatValue(unit, value, currency);
}

function seriesCurrency(series: KpiPoint[]): string | null {
  for (const point of series) {
    if (point.currency !== undefined && point.currency !== "") {
      return point.currency;
    }
  }
  return null;
}

function showTotal(unit: Unit): boolean {
  return unit === "count" || unit === "currency";
}

function missingReportMessage(
  def: KpiDef,
  app: string,
  from: string,
  to: string,
  bucket: string | null,
): string {
  const lines = [
    `No stored data for ${def.id} for ${app} between ${from} and ${to}. Run reports_sync to download the Play Console monthly reports.`,
  ];
  if (bucket === null) {
    lines.push("Set the Reports bucket in the plugin settings (PCI_GCS_BUCKET) first.");
  }
  return lines.join(" ");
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

function kpiRanges(
  defs: KpiDef[],
  cutoffs: Map<string, string | null>,
  requestedFrom: string | undefined,
  requestedTo: string | undefined,
  today: string,
): Map<string, KpiRange> {
  const ranges = new Map<string, KpiRange>();
  for (const def of defs) {
    const cutoff = cutoffs.get(def.id) ?? null;
    const to =
      requestedTo === undefined
        ? cutoff ?? today
        : cutoff !== null && requestedTo > cutoff
          ? cutoff
          : requestedTo;
    const from = requestedFrom ?? shiftDate(to, -27);
    ranges.set(def.id, {
      from,
      to,
      clampedTo: requestedTo !== undefined && to !== requestedTo ? to : null,
    });
  }
  return ranges;
}

function requestedRange(
  requestedFrom: string | undefined,
  requestedTo: string | undefined,
  ranges: Map<string, KpiRange>,
  today: string,
): { from: string; to: string } {
  if (requestedTo !== undefined) {
    return { from: requestedFrom ?? shiftDate(requestedTo, -27), to: requestedTo };
  }
  let from: string | null = null;
  let to: string | null = null;
  for (const range of ranges.values()) {
    if (from === null || range.from < from) {
      from = range.from;
    }
    if (to === null || range.to > to) {
      to = range.to;
    }
  }
  return { from: requestedFrom ?? from ?? today, to: to ?? today };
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
  requestedFrom: string,
  requestedTo: string,
  granularity: Granularity,
  breakdown: string | undefined,
  freshness: Record<string, string | null>,
  results: KpiResult[],
): string {
  const lines: string[] = [
    `# Play KPIs for ${app}`,
    "",
    `${requestedFrom} to ${requestedTo} (${granularity})`,
  ];
  const freshnessParts = Object.entries(freshness).map(
    ([metricSet, date]) => `${metricSet}: ${date ?? "unknown"}`,
  );
  if (freshnessParts.length > 0) {
    lines.push(`Freshness (latest end date): ${freshnessParts.join(", ")}`);
  }
  const withTotal = results.some((result) => showTotal(result.def.unit));
  lines.push(
    "",
    withTotal
      ? "| KPI | Latest | Average | Total | Previous | Δ | Trend | Status | Threshold |"
      : "| KPI | Latest | Average | Previous | Δ | Trend | Status | Threshold |",
    withTotal
      ? "| --- | ---: | ---: | ---: | ---: | ---: | --- | --- | ---: |"
      : "| --- | ---: | ---: | ---: | ---: | --- | --- | ---: |",
  );
  for (const result of results) {
    const { def, summary } = result;
    const currency = seriesCurrency(result.series);
    const totalCell = withTotal
      ? ` ${formatted(def.unit, summary.total, currency)} |`
      : "";
    lines.push(
      `| ${cell(def.label)} | ${formatted(def.unit, summary.latest, currency)} | ${formatted(
        def.unit,
        summary.average,
        currency,
      )} |${totalCell} ${formatted(def.unit, summary.previousAverage, currency)} | ${formattedDelta(
        summary.deltaPct,
      )} | ${summary.trend} | ${summary.status} | ${formatted(
        def.unit,
        summary.threshold,
        currency,
      )} |`,
    );
  }

  for (const result of results) {
    const { def, series } = result;
    const currency = seriesCurrency(series);
    lines.push("", `## ${def.label} (${def.id})`, "");
    if (result.clampedTo !== null) {
      lines.push(`Clamped to ${result.clampedTo} by data freshness.`, "");
    }
    if (breakdown !== undefined && result.breakdown !== undefined) {
      lines.push(
        `| ${breakdown} | Average | Δ | Status |`,
        "| --- | ---: | ---: | --- |",
      );
      for (const entry of result.breakdown) {
        lines.push(
          `| ${cell(entry.value)} | ${formatted(
            def.unit,
            entry.summary.average,
            currency,
          )} | ${formattedDelta(entry.summary.deltaPct)} | ${entry.summary.status} |`,
        );
      }
      lines.push("");
    }
    const points = series.slice(-14);
    if (points.length === 0) {
      lines.push(result.message ?? "No data.");
      continue;
    }
    lines.push("| Date | Value | Users | Dimensions |", "| --- | ---: | ---: | --- |");
    for (const point of points) {
      lines.push(
        `| ${point.date} | ${formatValue(def.unit, point.value, point.currency)} | ${formatted(
          "count",
          point.users ?? null,
        )} | ${cell(dimensionsLabel(point.dims))} |`,
      );
    }
  }
  return lines.join("\n");
}

export function createServer({ config, client, now }: ServerDeps): McpServer {
  const server = new McpServerClass({ name: "play-console-insights", version: "0.1.0" });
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
      description:
        "List the Android vitals and Play Console report KPIs this server can query.",
      inputSchema: { source: z.enum(["reporting", "gcs_stats", "gcs_finance"]).optional() },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      guard(async () => {
        const catalog =
          args.source === undefined
            ? [...KPI_CATALOG]
            : KPI_CATALOG.filter((def) => def.source === args.source);
        const entries = catalog.map((def) => ({
          id: def.id,
          label: def.label,
          source: def.source,
          unit: def.unit,
          granularities: def.granularities,
          dimensions: def.dimensions,
          threshold: def.badBehaviorThreshold ?? null,
          description: def.description,
        }));
        const lines = [
          "# KPI catalog",
          "",
          "| ID | Label | Source | Unit | Granularities | Dimensions | Threshold | Description |",
          "| --- | --- | --- | --- | --- | --- | --- | --- |",
        ];
        for (const def of entries) {
          lines.push(
            `| ${def.id} | ${cell(def.label)} | ${def.source} | ${def.unit} | ${def.granularities.join(
              ", ",
            )} | ${def.dimensions.length === 0 ? "—" : def.dimensions.join(", ")} | ${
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
      title: "Query Play KPIs",
      description:
        "Query Android vitals and Play Console report KPIs for an app, with period comparison and threshold status.",
      inputSchema: {
        app: z.string().optional(),
        kpis: z.array(z.string()).min(1).max(10),
        from: z.string().regex(DATE_PATTERN).optional(),
        to: z.string().regex(DATE_PATTERN).optional(),
        granularity: z.enum(["daily", "hourly"]).default("daily"),
        breakdown: z.enum(BREAKDOWN_DIMENSIONS).optional(),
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
            "No app given. Pass app or set the default package (PCI_DEFAULT_PACKAGE).",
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
          if (args.breakdown !== undefined && !def.dimensions.includes(args.breakdown)) {
            const supported =
              def.dimensions.length === 0 ? "none" : def.dimensions.join(", ");
            return errorResult(
              `KPI "${def.id}" does not support breakdown by "${args.breakdown}". Supported: ${supported}.`,
            );
          }
        }

        const vitalsDefs = defs.filter((def) => def.source === "reporting");
        const reportDefs = defs.filter((def) => def.source !== "reporting");
        const freshnessOutput: Record<string, string | null> = {};
        const cutoffs = new Map<string, string | null>();
        const today = toDateString(clock());

        let store: Store | null = null;
        try {
          if (vitalsDefs.length > 0) {
            const metricSets = Array.from(new Set(vitalsDefs.map((def) => def.metricSet)));
            const metricCutoffs = new Map<string, string | null>();
            for (const metricSet of metricSets) {
              const freshness = await getFreshness(client, app, metricSet);
              freshnessOutput[metricSet] =
                granularity === "daily" ? freshness.DAILY ?? null : freshness.HOURLY ?? null;
              metricCutoffs.set(metricSet, latestDataDate(freshness, granularity));
            }
            for (const def of vitalsDefs) {
              cutoffs.set(def.id, metricCutoffs.get(def.metricSet) ?? null);
            }
          }

          if (reportDefs.length > 0) {
            const { openStore } = await import("./store.js");
            store = openStore(resolveDataDir(config));
            const coverage = store.coverage(app);
            for (const def of reportDefs) {
              const latest = coverage.find((entry) => entry.kpi === def.id)?.to ?? null;
              freshnessOutput[def.id] = latest;
              cutoffs.set(def.id, latest);
            }
          }

          let ranges = new Map<string, KpiRange>();
          let requested = { from: today, to: today };
          try {
            ranges = kpiRanges(defs, cutoffs, args.from, args.to, today);
            requested = requestedRange(args.from, args.to, ranges, today);
            for (const range of ranges.values()) {
              parseDate(range.from);
              parseDate(range.to);
              if (range.from > range.to) {
                throw new Error(
                  `from (${range.from}) must be on or before to (${range.to}).`,
                );
              }
            }
            parseDate(requested.from);
            parseDate(requested.to);
          } catch (error) {
            return errorResult(error instanceof Error ? error.message : String(error));
          }

          const groupsFor = (groupDefs: KpiDef[]): Map<string, KpiGroup> => {
            const groups = new Map<string, KpiGroup>();
            for (const def of groupDefs) {
              const range = ranges.get(def.id) ?? {
                from: requested.from,
                to: requested.to,
                clampedTo: null,
              };
              const key = `${range.from}\u0000${range.to}`;
              const group = groups.get(key);
              if (group === undefined) {
                groups.set(key, { defs: [def], from: range.from, to: range.to });
              } else {
                group.defs.push(def);
              }
            }
            return groups;
          };

          const currentByKpi = new Map<string, KpiPoint[]>();
          const previousByKpi = new Map<string, KpiPoint[]>();

          for (const group of groupsFor(vitalsDefs).values()) {
            const currentPoints = inRange(
              await queryKpis(client, {
                app,
                kpis: group.defs,
                from: group.from,
                to: group.to,
                granularity,
                breakdown: args.breakdown,
                filter: args.filter,
                cohort,
              }),
              group.from,
              group.to,
            );
            for (const def of group.defs) {
              currentByKpi.set(
                def.id,
                currentPoints.filter((point) => point.kpi === def.id),
              );
            }
            if (!compare) {
              continue;
            }
            const length = daysBetween(group.from, group.to) + 1;
            const previousTo = shiftDate(group.from, -1);
            const previousFrom = shiftDate(previousTo, -(length - 1));
            const previousPoints = inRange(
              await queryKpis(client, {
                app,
                kpis: group.defs,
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
            for (const def of group.defs) {
              previousByKpi.set(
                def.id,
                previousPoints.filter((point) => point.kpi === def.id),
              );
            }
          }

          if (store !== null) {
            for (const group of groupsFor(reportDefs).values()) {
              const kpiIds = group.defs.map((def) => def.id);
              const currentPoints = store.readPoints({
                app,
                kpis: kpiIds,
                from: group.from,
                to: group.to,
                dim: args.breakdown,
              });
              for (const def of group.defs) {
                currentByKpi.set(
                  def.id,
                  currentPoints.filter((point) => point.kpi === def.id),
                );
              }
              if (!compare) {
                continue;
              }
              const length = daysBetween(group.from, group.to) + 1;
              const previousTo = shiftDate(group.from, -1);
              const previousFrom = shiftDate(previousTo, -(length - 1));
              const previousPoints = store.readPoints({
                app,
                kpis: kpiIds,
                from: previousFrom,
                to: previousTo,
                dim: args.breakdown,
              });
              for (const def of group.defs) {
                previousByKpi.set(
                  def.id,
                  previousPoints.filter((point) => point.kpi === def.id),
                );
              }
            }
          }

          const results: KpiResult[] = defs.map((def) => {
            const range = ranges.get(def.id) ?? {
              from: requested.from,
              to: requested.to,
              clampedTo: null,
            };
            const current = currentByKpi.get(def.id) ?? [];
            const previous = previousByKpi.get(def.id) ?? [];
            const series = [...current].sort((left, right) =>
              left.date.localeCompare(right.date),
            );
            const result: KpiResult = {
              def,
              from: range.from,
              to: range.to,
              clampedTo: range.clampedTo,
              summary: summarize(def, series, previous),
              series,
            };
            if (args.breakdown !== undefined) {
              result.breakdown = summarizeBreakdown(def, args.breakdown, current, previous);
            }
            if (def.source !== "reporting" && store !== null) {
              const missing =
                args.breakdown === undefined
                  ? current.length === 0
                  : store.readPoints({
                      app,
                      kpis: [def.id],
                      from: range.from,
                      to: range.to,
                    }).length === 0;
              if (missing) {
                result.message = missingReportMessage(
                  def,
                  app,
                  range.from,
                  range.to,
                  config.reportsBucket,
                );
              }
            }
            return result;
          });

          const effectiveFrom = results.reduce(
            (earliest, result) => (result.from < earliest ? result.from : earliest),
            results[0]?.from ?? requested.from,
          );
          const effectiveTo = results.reduce(
            (latest, result) => (result.to > latest ? result.to : latest),
            results[0]?.to ?? requested.to,
          );
          const clampedValues = new Set(
            results
              .map((result) => result.clampedTo)
              .filter((value): value is string => value !== null),
          );
          const allClamped = results.every((result) => result.clampedTo !== null);
          const clampedTo =
            allClamped && clampedValues.size === 1 ? [...clampedValues][0] ?? null : null;

          const output: Record<string, unknown> = {
            app,
            from: effectiveFrom,
            to: effectiveTo,
            granularity,
            freshness: freshnessOutput,
            kpis: results.map((result) => {
              const entry: Record<string, unknown> = {
                from: result.from,
                to: result.to,
                clampedTo: result.clampedTo,
                summary: result.summary,
                series: result.series,
              };
              if (args.breakdown !== undefined) {
                entry.breakdown = result.breakdown ?? [];
              }
              if (result.message !== undefined) {
                entry.message = result.message;
              }
              return entry;
            }),
          };
          if (clampedTo !== null) {
            output.clampedTo = clampedTo;
          }

          return textResult(
            renderKpiQueryText(
              app,
              requested.from,
              requested.to,
              granularity,
              args.breakdown,
              freshnessOutput,
              results,
            ),
            output,
          );
        } finally {
          store?.close();
        }
      }),
  );

  server.registerTool(
    "reports_sync",
    {
      title: "Sync monthly reports",
      description:
        "Download Play Console monthly reports (installs, ratings, store performance, revenue) from Cloud Storage into the local cache.",
      inputSchema: {
        app: z.string().optional(),
        months: z.number().int().min(1).max(24).default(3),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      guard(async () => {
        if (config.reportsBucket === null) {
          return errorResult(
            "No Reports bucket configured. Set the Reports bucket in the plugin settings (PCI_GCS_BUCKET), then run reports_sync again.",
          );
        }
        const app = resolveApp(args.app, config.defaultPackage);
        const { openStore } = await import("./store.js");
        const { syncReports } = await import("./reports.js");
        const store = openStore(resolveDataDir(config));
        try {
          const result = await syncReports(client, store, {
            bucket: config.reportsBucket,
            apps: app === null ? undefined : [app],
            months: args.months ?? 3,
            now: clock(),
          });
          const lines = [
            "# Reports sync",
            "",
            `Bucket: ${config.reportsBucket}`,
            `Downloaded ${result.downloaded}, skipped ${result.skipped}, stored ${result.points} points.`,
          ];
          if (result.warnings.length > 0) {
            lines.push("", "## Warnings", "");
            for (const warning of result.warnings) {
              lines.push(`- ${cell(warning)}`);
            }
          }
          lines.push(
            "",
            "## Coverage",
            "",
            "| App | KPI | From | To | Points |",
            "| --- | --- | --- | --- | ---: |",
          );
          for (const entry of result.coverage) {
            lines.push(
              `| ${cell(entry.app)} | ${entry.kpi} | ${entry.from} | ${entry.to} | ${entry.points} |`,
            );
          }
          if (result.coverage.length === 0) {
            lines.push("| — | — | — | — | — |");
          }
          return textResult(lines.join("\n"), { ...result });
        } finally {
          store.close();
        }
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
            "No app given. Pass app or set the default package (PCI_DEFAULT_PACKAGE).",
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
            "No app given. Pass app or set the default package (PCI_DEFAULT_PACKAGE).",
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
