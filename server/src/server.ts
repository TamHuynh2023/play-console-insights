import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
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
import type { WatchFile } from "./monitor.js";
import {
  getTracks,
  listReviews,
  replyToReview,
  updateRollout,
  type ReviewInfo,
  type TrackInfo,
} from "./publisher.js";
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

type ReviewsSummary = {
  app: string;
  count: number;
  averageStars: number | null;
  distribution: Array<{ stars: number; count: number }>;
  unanswered: number;
  unansweredLowStars: number;
  versions: Array<{ versionCode: number | null; count: number }>;
  languages: Array<{ language: string; count: number }>;
  oldest: string | null;
  newest: string | null;
};

function rolloutPercent(status: string, userFraction: number | null): string {
  if (status === "completed") {
    return "100%";
  }
  if (userFraction === null) {
    return "—";
  }
  return `${Number((userFraction * 100).toFixed(2))}%`;
}

function starLabel(stars: number): string {
  const filled = Math.max(0, Math.min(5, Math.round(stars)));
  return `${"★".repeat(filled)}${"☆".repeat(5 - filled)} ${stars}/5`;
}

function isoDay(value: string): string {
  return value === "" ? "—" : value.slice(0, 10);
}

function renderReviewsList(app: string, reviews: ReviewInfo[]): string {
  const lines = [
    `# Reviews for ${app}`,
    "",
    "Google Play returns reviews only from about the last 7 days, plus older reviews edited recently.",
  ];
  if (reviews.length === 0) {
    lines.push("", "No reviews matched.");
    return lines.join("\n");
  }
  for (const review of reviews) {
    const version = review.versionCode === null ? "v—" : `v${review.versionCode}`;
    const versionName = review.versionName === "" ? "" : ` (${review.versionName})`;
    const language = review.language === "" ? "—" : review.language;
    lines.push(
      "",
      `## ${starLabel(review.stars)} · ${isoDay(review.lastModified)} · ${version}${versionName} · ${language}`,
      "",
      review.text === "" ? "_(no text)_" : review.text.slice(0, 500),
    );
    if (review.reply !== null) {
      lines.push("", `> Reply (${isoDay(review.reply.lastModified)}): ${review.reply.text}`);
    }
  }
  return lines.join("\n");
}

function topVersionCounts(reviews: ReviewInfo[]): Array<{ versionCode: number | null; count: number }> {
  const counts = new Map<number | null, number>();
  for (const review of reviews) {
    counts.set(review.versionCode, (counts.get(review.versionCode) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((left, right) => {
      const byCount = right[1] - left[1];
      if (byCount !== 0) {
        return byCount;
      }
      return (right[0] ?? 0) - (left[0] ?? 0);
    })
    .slice(0, 5)
    .map(([versionCode, count]) => ({ versionCode, count }));
}

function topLanguageCounts(reviews: ReviewInfo[]): Array<{ language: string; count: number }> {
  const counts = new Map<string, number>();
  for (const review of reviews) {
    counts.set(review.language, (counts.get(review.language) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((left, right) => {
      const byCount = right[1] - left[1];
      return byCount !== 0 ? byCount : left[0].localeCompare(right[0]);
    })
    .slice(0, 5)
    .map(([language, count]) => ({ language, count }));
}

function summarizeReviews(app: string, reviews: ReviewInfo[]): ReviewsSummary {
  const count = reviews.length;
  const averageStars =
    count === 0 ? null : reviews.reduce((sum, review) => sum + review.stars, 0) / count;
  const distribution = [1, 2, 3, 4, 5].map((stars) => ({
    stars,
    count: reviews.filter((review) => review.stars === stars).length,
  }));
  const unansweredReviews = reviews.filter((review) => review.reply === null);
  const dates = reviews
    .map((review) => review.lastModified)
    .filter((value) => value !== "")
    .sort();
  return {
    app,
    count,
    averageStars,
    distribution,
    unanswered: unansweredReviews.length,
    unansweredLowStars: unansweredReviews.filter(
      (review) => review.stars >= 1 && review.stars <= 3,
    ).length,
    versions: topVersionCounts(reviews),
    languages: topLanguageCounts(reviews),
    oldest: dates[0] ?? null,
    newest: dates[dates.length - 1] ?? null,
  };
}

function renderReviewsSummary(summary: ReviewsSummary): string {
  const lines = [
    `# Reviews summary for ${summary.app}`,
    "",
    `- Reviews: ${summary.count}`,
    `- Average: ${summary.averageStars === null ? "—" : formatValue("stars", summary.averageStars)}`,
    `- Unanswered: ${summary.unanswered} (${summary.unansweredLowStars} rated 1-3 stars)`,
    `- Oldest: ${isoDay(summary.oldest ?? "")} · Newest: ${isoDay(summary.newest ?? "")}`,
    "",
    "| Stars | Reviews |",
    "| ---: | ---: |",
  ];
  for (const entry of summary.distribution) {
    lines.push(`| ${entry.stars} | ${entry.count} |`);
  }
  lines.push("", "## Top versions", "", "| Version | Reviews |", "| --- | ---: |");
  if (summary.versions.length === 0) {
    lines.push("| — | 0 |");
  }
  for (const entry of summary.versions) {
    lines.push(
      `| ${entry.versionCode === null ? "unknown" : entry.versionCode} | ${entry.count} |`,
    );
  }
  lines.push("", "## Top languages", "", "| Language | Reviews |", "| --- | ---: |");
  if (summary.languages.length === 0) {
    lines.push("| — | 0 |");
  }
  for (const entry of summary.languages) {
    lines.push(`| ${cell(entry.language === "" ? "unknown" : entry.language)} | ${entry.count} |`);
  }
  return lines.join("\n");
}

function renderReleaseStatus(app: string, tracks: TrackInfo[]): string {
  const lines = [`# Releases for ${app}`];
  if (tracks.length === 0) {
    lines.push("", "No tracks found.");
    return lines.join("\n");
  }
  for (const track of tracks) {
    lines.push("", `## ${track.track === "" ? "unknown" : track.track}`, "");
    if (track.releases.length === 0) {
      lines.push("No releases.");
      continue;
    }
    lines.push(
      "| Release | Status | Version codes | Rollout | Release notes |",
      "| --- | --- | --- | ---: | ---: |",
    );
    for (const release of track.releases) {
      lines.push(
        `| ${cell(release.name === "" ? "—" : release.name)} | ${cell(
          release.status === "" ? "—" : release.status,
        )} | ${
          release.versionCodes.length === 0 ? "—" : release.versionCodes.join(", ")
        } | ${rolloutPercent(release.status, release.userFraction)} | ${release.releaseNotes.length} |`,
      );
    }
  }
  return lines.join("\n");
}

function watchPath(config: Config): string {
  return path.join(resolveDataDir(config), "watch.json");
}

export function createServer({ config, client, now }: ServerDeps): McpServer {
  const server = new McpServerClass({ name: "play-console-insights", version: "0.1.0" });
  const clock = typeof now === "function" ? now : () => now ?? new Date();

  server.registerTool(
    "apps_list",
    {
      title: "List Play apps",
      description:
        "List the Google Play apps the configured service account can access. Use it when you need a package name for another tool.",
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
        "List the Android vitals and Play Console report KPIs this server can query, with units, dimensions and thresholds. Use it to find a KPI id or check which breakdowns a KPI supports.",
      inputSchema: {
        source: z
          .enum(["reporting", "gcs_stats", "gcs_finance"])
          .optional()
          .describe(
            "Data source to filter by: reporting for Android vitals, gcs_stats for Play Console report stats or gcs_finance for revenue. Defaults to every source.",
          ),
      },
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
        "Query Android vitals and Play Console report KPIs for an app, with period comparison, threshold status and optional breakdowns. Use it to check stability, installs, ratings or revenue over a date range.",
      inputSchema: {
        app: z
          .string()
          .optional()
          .describe(
            "Android package name, such as com.example.app. Defaults to the plugin's default package.",
          ),
        kpis: z
          .array(z.string())
          .min(1)
          .max(10)
          .describe(
            "KPI ids from kpi_catalog, such as user_perceived_crash_rate. Pass 1 to 10 ids.",
          ),
        from: z
          .string()
          .regex(DATE_PATTERN)
          .optional()
          .describe(
            "Inclusive date, YYYY-MM-DD. Defaults to the 28 days ending at the latest available data.",
          ),
        to: z
          .string()
          .regex(DATE_PATTERN)
          .optional()
          .describe(
            "Inclusive date, YYYY-MM-DD. Defaults to the latest available data.",
          ),
        granularity: z
          .enum(["daily", "hourly"])
          .default("daily")
          .describe("Aggregation period, daily or hourly. Defaults to daily."),
        breakdown: z
          .enum(BREAKDOWN_DIMENSIONS)
          .optional()
          .describe(
            "Split each KPI by this dimension; must be one the KPI supports (see kpi_catalog).",
          ),
        filter: z
          .object({})
          .catchall(z.string())
          .optional()
          .describe(
            "Extra API filters as key-value pairs, such as versionCode 1252 or countryCode US. Omit for no filter.",
          ),
        compare: z
          .boolean()
          .default(true)
          .describe("Compare with the previous period of equal length. Defaults to true."),
        cohort: z
          .enum(["OS_PUBLIC", "APP_TESTERS"])
          .default("OS_PUBLIC")
          .describe("User cohort, OS_PUBLIC or APP_TESTERS. Defaults to OS_PUBLIC."),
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
        "Download Play Console monthly reports (installs, ratings, store performance, revenue) from Cloud Storage into the local cache. Use it before querying report KPIs when the local cache is empty.",
      inputSchema: {
        app: z
          .string()
          .optional()
          .describe(
            "Android package name, such as com.example.app. Defaults to every app in the reports bucket.",
          ),
        months: z
          .number()
          .int()
          .min(1)
          .max(24)
          .default(3)
          .describe("How many recent months to sync, 1 to 24. Defaults to 3."),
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
      description:
        "List Android vitals anomalies detected for an app. Use it to see spikes Google flagged in crash or ANR metrics.",
      inputSchema: {
        app: z
          .string()
          .optional()
          .describe(
            "Android package name, such as com.example.app. Defaults to the plugin's default package.",
          ),
        from: z
          .string()
          .regex(DATE_PATTERN)
          .optional()
          .describe(
            "Earliest day to include, YYYY-MM-DD. Defaults to 28 days before today.",
          ),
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
        "List the top error issues in Android vitals by affected users or report count. Use it to find the crashes and ANRs behind a stability change.",
      inputSchema: {
        app: z
          .string()
          .optional()
          .describe(
            "Android package name, such as com.example.app. Defaults to the plugin's default package.",
          ),
        from: z
          .string()
          .regex(DATE_PATTERN)
          .optional()
          .describe("Earliest day to include, YYYY-MM-DD. Defaults to 7 days before to."),
        to: z
          .string()
          .regex(DATE_PATTERN)
          .optional()
          .describe("Latest day to include, YYYY-MM-DD. Defaults to today."),
        type: z
          .enum(["CRASH", "ANR"])
          .optional()
          .describe("Issue type to include, CRASH or ANR. Defaults to both."),
        orderBy: z
          .enum(["users", "reports"])
          .default("users")
          .describe("Sort by affected users or error reports. Defaults to users."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(10)
          .describe("Maximum number of issues to return, 1 to 50. Defaults to 10."),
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

  server.registerTool(
    "reviews_list",
    {
      title: "List reviews",
      description:
        "List recent user reviews with stars, version, language and any developer reply. Use it to read what users say about a release or find reviews to answer.",
      inputSchema: {
        app: z
          .string()
          .optional()
          .describe(
            "Android package name, such as com.example.app. Defaults to the plugin's default package.",
          ),
        stars: z
          .array(z.number().int().min(1).max(5))
          .optional()
          .describe(
            "Only include reviews with these star ratings, each 1 to 5, such as [1, 2, 3]. Defaults to every rating.",
          ),
        language: z
          .string()
          .optional()
          .describe(
            "Only include reviews whose reviewer language matches this code, such as en or de. Defaults to every language.",
          ),
        versionCode: z
          .number()
          .int()
          .optional()
          .describe(
            "Only include reviews written on this app version code, such as 1252. Defaults to every version.",
          ),
        unansweredOnly: z
          .boolean()
          .optional()
          .describe("Only include reviews without a developer reply. Defaults to false."),
        translationLanguage: z
          .string()
          .optional()
          .describe(
            "Language code to translate review text into, such as en. Defaults to Google's automatic translation.",
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(30)
          .describe(
            "Maximum number of reviews to return after filtering, 1 to 100. Defaults to 30.",
          ),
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
        const reviews = await listReviews(client, app, {
          translationLanguage: args.translationLanguage,
        });
        const filtered = reviews
          .filter((review) => args.stars === undefined || args.stars.includes(review.stars))
          .filter(
            (review) => args.language === undefined || review.language === args.language,
          )
          .filter(
            (review) =>
              args.versionCode === undefined || review.versionCode === args.versionCode,
          )
          .filter((review) => args.unansweredOnly !== true || review.reply === null)
          .slice(0, args.limit ?? 30);
        return textResult(renderReviewsList(app, filtered), {
          app,
          count: filtered.length,
          reviews: filtered,
        });
      }),
  );

  server.registerTool(
    "reviews_summary",
    {
      title: "Summarize reviews",
      description:
        "Summarize recent reviews with the star distribution, unanswered counts and top versions and languages. Use it to see the rating mix before reading individual reviews.",
      inputSchema: {
        app: z
          .string()
          .optional()
          .describe(
            "Android package name, such as com.example.app. Defaults to the plugin's default package.",
          ),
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
        const summary = summarizeReviews(app, await listReviews(client, app));
        return textResult(renderReviewsSummary(summary), { ...summary });
      }),
  );

  server.registerTool(
    "release_status",
    {
      title: "Release status",
      description:
        "Show every track with its releases, statuses, version codes and rollout percentages. Use it to check what is live or in a staged rollout.",
      inputSchema: {
        app: z
          .string()
          .optional()
          .describe(
            "Android package name, such as com.example.app. Defaults to the plugin's default package.",
          ),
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
        const tracks = await getTracks(client, app);
        return textResult(renderReleaseStatus(app, tracks), { app, tracks });
      }),
  );

  server.registerTool(
    "review_reply",
    {
      title: "Reply to a review",
      description:
        "Post or update the public developer reply to one review and return the posted reply. Use it only after the user approves the exact text and write actions are enabled.",
      inputSchema: {
        app: z
          .string()
          .optional()
          .describe(
            "Android package name, such as com.example.app. Defaults to the plugin's default package.",
          ),
        reviewId: z
          .string()
          .min(1)
          .describe("Review id from reviews_list, such as gp:AOqpTOH... . Required."),
        text: z
          .string()
          .min(1)
          .max(350)
          .describe("Public reply text, 1 to 350 characters."),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) =>
      guard(async () => {
        if (!config.enableWrites) {
          return errorResult(
            "Write actions are disabled. Turn on 'Enable write actions' in the plugin settings.",
          );
        }
        const app = resolveApp(args.app, config.defaultPackage);
        if (app === null) {
          return errorResult(
            "No app given. Pass app or set the default package (PCI_DEFAULT_PACKAGE).",
          );
        }
        const posted = await replyToReview(client, app, args.reviewId, args.text);
        const lines = [`Reply posted to review ${posted.reviewId} on ${app}.`];
        if (posted.lastModified !== null) {
          lines.push("", `Posted at ${posted.lastModified}.`);
        }
        lines.push("", `> ${posted.text}`);
        return textResult(lines.join("\n"), { app, ...posted });
      }),
  );

  server.registerTool(
    "rollout_update",
    {
      title: "Update a rollout",
      description:
        "Change the user fraction, halt, resume or complete the active release on a track. Use it only when the user asks for the change and write actions are enabled.",
      inputSchema: {
        app: z
          .string()
          .optional()
          .describe(
            "Android package name, such as com.example.app. Defaults to the plugin's default package.",
          ),
        track: z
          .string()
          .default("production")
          .describe("Track id to change, such as production or beta. Defaults to production."),
        action: z
          .enum(["set_fraction", "halt", "resume", "complete"])
          .describe(
            "Rollout change to apply: set_fraction, halt, resume or complete.",
          ),
        fraction: z
          .number()
          .optional()
          .describe(
            "New user fraction for set_fraction, greater than 0 and less than 1, such as 0.1. Required for set_fraction.",
          ),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) =>
      guard(async () => {
        if (!config.enableWrites) {
          return errorResult(
            "Write actions are disabled. Turn on 'Enable write actions' in the plugin settings.",
          );
        }
        const app = resolveApp(args.app, config.defaultPackage);
        if (app === null) {
          return errorResult(
            "No app given. Pass app or set the default package (PCI_DEFAULT_PACKAGE).",
          );
        }
        const track = args.track ?? "production";
        const change = await updateRollout(client, app, {
          track,
          action: args.action,
          fraction: args.fraction,
        });
        const lines = [
          `# Rollout ${args.action} on ${app} (${track})`,
          "",
          "| | Status | Rollout | Version codes |",
          "| --- | --- | ---: | --- |",
          `| Before | ${change.before.status} | ${rolloutPercent(
            change.before.status,
            change.before.userFraction,
          )} | ${change.before.versionCodes.length === 0 ? "—" : change.before.versionCodes.join(", ")} |`,
          `| After | ${change.after.status} | ${rolloutPercent(
            change.after.status,
            change.after.userFraction,
          )} | ${change.after.versionCodes.length === 0 ? "—" : change.after.versionCodes.join(", ")} |`,
        ];
        return textResult(lines.join("\n"), {
          app,
          track,
          action: args.action,
          before: change.before,
          after: change.after,
        });
      }),
  );

  server.registerTool(
    "release_watch_set",
    {
      title: "Watch a release",
      description:
        "Save a release to watch in watch.json so the background monitor checks it hourly. Use it after asking the user to keep watching a rollout.",
      inputSchema: {
        app: z
          .string()
          .optional()
          .describe(
            "Android package name, such as com.example.app. Defaults to the plugin's default package.",
          ),
        versionCode: z
          .number()
          .int()
          .describe("Version code of the release to watch, such as 1252. Required."),
        previousVersionCode: z
          .number()
          .int()
          .optional()
          .describe(
            "Version code to compare against, usually the last stable release, such as 1250. Defaults to no comparison.",
          ),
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
        const watch: WatchFile = {
          app,
          versionCode: args.versionCode,
          previousVersionCode: args.previousVersionCode ?? null,
          keyFile: config.keyFile,
          startedAt: clock().toISOString(),
        };
        const file = watchPath(config);
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify(watch, null, 2)}\n`, { mode: 0o600 });
        chmodSync(file, 0o600);
        const comparedWith =
          watch.previousVersionCode === null ? "" : ` against v${watch.previousVersionCode}`;
        return textResult(`Watching ${app} v${watch.versionCode}${comparedWith}.`, { watch });
      }),
  );

  server.registerTool(
    "release_watch_clear",
    {
      title: "Clear the release watch",
      description:
        "Remove the saved release watch so the background monitor stops checking. Use it when a rollout completes or the user stops watching.",
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      guard(async () => {
        rmSync(watchPath(config), { force: true });
        return textResult("Release watch cleared.", { cleared: true });
      }),
  );

  return server;
}
