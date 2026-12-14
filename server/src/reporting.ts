import type { KpiDef } from "./catalog.js";
import type { GoogleClient } from "./http.js";
import type { KpiPoint } from "./kpi.js";

const BASE_URL = "https://playdeveloperreporting.googleapis.com/v1beta1";
const DAILY_TIME_ZONE = "America/Los_Angeles";
const HOURLY_TIME_ZONE = "UTC";

export type Granularity = "daily" | "hourly";
export type Cohort = "OS_PUBLIC" | "APP_TESTERS";

export type AppInfo = {
  packageName: string;
  displayName: string;
};

type RawApp = {
  packageName?: string;
  displayName?: string;
};

type AppSearchResponse = {
  apps?: RawApp[];
  nextPageToken?: string;
};

export async function searchApps(client: GoogleClient): Promise<AppInfo[]> {
  const apps: AppInfo[] = [];
  let pageToken: string | undefined;
  do {
    const response = await client.request<AppSearchResponse>({
      method: "GET",
      url: `${BASE_URL}/apps:search`,
      query: pageToken === undefined ? undefined : { pageToken },
    });
    for (const app of response.apps ?? []) {
      if (app.packageName !== undefined && app.packageName !== "") {
        apps.push({
          packageName: app.packageName,
          displayName:
            app.displayName !== undefined && app.displayName !== ""
              ? app.displayName
              : app.packageName,
        });
      }
    }
    pageToken = response.nextPageToken;
  } while (pageToken !== undefined && pageToken !== "");
  return apps;
}

export type QueryKpisOptions = {
  app: string;
  kpis: KpiDef[];
  from: string;
  to: string;
  granularity: Granularity;
  breakdown?: string;
  filter?: Record<string, string>;
  cohort?: Cohort;
  notes?: string[];
};

const PERCENT_CONVERTED_NOTE = "Google returned percentages; converted.";

type GoogleDateTimeValue = {
  year?: number;
  month?: number;
  day?: number;
  hours?: number;
  timeZone?: { id?: string };
};

type TimelineSpec = {
  aggregationPeriod: "DAILY" | "HOURLY";
  startTime: GoogleDateTimeValue;
  endTime: GoogleDateTimeValue;
};

type RawMetricValue = {
  metric?: string;
  decimalValue?: { value?: string };
};

type RawDimensionValue = {
  dimension?: string;
  stringValue?: string;
  int64Value?: string;
};

type RawMetricsRow = {
  aggregationPeriod?: string;
  startTime?: GoogleDateTimeValue;
  dimensions?: RawDimensionValue[];
  metrics?: RawMetricValue[];
};

type MetricSetQueryResponse = {
  rows?: RawMetricsRow[];
  nextPageToken?: string;
};

type MetricSetQueryBody = {
  metrics: string[];
  dimensions: string[];
  timelineSpec: TimelineSpec;
  filter?: string;
  userCohort: Cohort;
  pageSize: number;
  pageToken?: string;
};

type DateParts = {
  year: number;
  month: number;
  day: number;
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function parseDate(date: string): DateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (match === null) {
    throw new Error(`Invalid date "${date}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1] ?? "0");
  const month = Number(match[2] ?? "0");
  const day = Number(match[3] ?? "0");
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`Invalid date "${date}". Expected a real calendar date.`);
  }
  return { year, month, day };
}

export function formatDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

export function shiftDate(date: string, days: number): string {
  const parts = parseDate(date);
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return formatDate(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

export function daysBetween(from: string, to: string): number {
  const start = parseDate(from);
  const end = parseDate(to);
  const startTime = Date.UTC(start.year, start.month - 1, start.day);
  const endTime = Date.UTC(end.year, end.month - 1, end.day);
  return Math.round((endTime - startTime) / 86_400_000);
}

export function toDateString(date: Date): string {
  return formatDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

function googleDateString(value: GoogleDateTimeValue | undefined): string | null {
  if (value === undefined) {
    return null;
  }
  if (value.year === undefined || value.month === undefined || value.day === undefined) {
    return null;
  }
  return formatDate(value.year, value.month, value.day);
}

function pointDate(startTime: GoogleDateTimeValue, granularity: Granularity): string | null {
  if (granularity === "hourly") {
    const date = googleDateString(startTime);
    if (date === null) {
      return null;
    }
    return `${date}T${pad2(startTime.hours ?? 0)}:00Z`;
  }
  return googleDateString(startTime);
}

function dateTimeAt(date: string, timeZone: string, hours: number | null): GoogleDateTimeValue {
  const parts = parseDate(date);
  const value: GoogleDateTimeValue = {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    timeZone: { id: timeZone },
  };
  if (hours !== null) {
    value.hours = hours;
  }
  return value;
}

function buildTimeline(from: string, to: string, granularity: Granularity): TimelineSpec {
  const endDate = shiftDate(to, 1);
  if (granularity === "hourly") {
    return {
      aggregationPeriod: "HOURLY",
      startTime: dateTimeAt(from, HOURLY_TIME_ZONE, 0),
      endTime: dateTimeAt(endDate, HOURLY_TIME_ZONE, 0),
    };
  }
  return {
    aggregationPeriod: "DAILY",
    startTime: dateTimeAt(from, DAILY_TIME_ZONE, null),
    endTime: dateTimeAt(endDate, DAILY_TIME_ZONE, null),
  };
}

export function renderFilter(filter: Record<string, string> | undefined): string | undefined {
  if (filter === undefined) {
    return undefined;
  }
  const clauses = Object.entries(filter)
    .filter(([key]) => key !== "")
    .map(([key, value]) => {
      if (key === "versionCode" || key === "apiLevel") {
        return `${key} = ${value}`;
      }
      const escaped = value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
      return `${key} = "${escaped}"`;
    });
  return clauses.length === 0 ? undefined : clauses.join(" AND ");
}

function metricValue(row: RawMetricsRow, metric: string): string | null {
  const found = (row.metrics ?? []).find((entry) => entry.metric === metric);
  const value = found?.decimalValue?.value;
  if (value === undefined) {
    return null;
  }
  return value === "" ? "0" : value;
}

function dimensionMap(row: RawMetricsRow): Record<string, string> {
  const dims: Record<string, string> = {};
  for (const dimension of row.dimensions ?? []) {
    if (dimension.dimension === undefined) {
      continue;
    }
    const value = dimension.stringValue ?? dimension.int64Value;
    if (value !== undefined) {
      dims[dimension.dimension] = value;
    }
  }
  return dims;
}

function ratioMetricNames(kpis: readonly KpiDef[]): Set<string> {
  const names = new Set<string>();
  for (const kpi of kpis) {
    if (kpi.unit !== "ratio") {
      continue;
    }
    names.add(kpi.apiMetric);
    if (kpi.rolling28dMetric !== undefined) {
      names.add(kpi.rolling28dMetric);
    }
  }
  return names;
}

function responseUsesPercent(
  rows: readonly RawMetricsRow[],
  ratioMetrics: ReadonlySet<string>,
): boolean {
  for (const row of rows) {
    for (const metric of row.metrics ?? []) {
      if (metric.metric === undefined || !ratioMetrics.has(metric.metric)) {
        continue;
      }
      const value = metric.decimalValue?.value;
      if (value === undefined || value === "") {
        continue;
      }
      const parsed = Number(value);
      if (Number.isFinite(parsed) && parsed > 1) {
        return true;
      }
    }
  }
  return false;
}

function mapRows(
  rows: RawMetricsRow[],
  kpis: KpiDef[],
  app: string,
  granularity: Granularity,
  percent: boolean,
): KpiPoint[] {
  const scale = percent ? 0.01 : 1;
  const points: KpiPoint[] = [];
  for (const row of rows) {
    if (row.startTime === undefined) {
      continue;
    }
    const date = pointDate(row.startTime, granularity);
    if (date === null) {
      continue;
    }
    const dims = dimensionMap(row);
    const userValue = metricValue(row, "distinctUsers");
    const users = userValue === null ? undefined : Number(userValue);
    for (const kpi of kpis) {
      const rawValue = metricValue(row, kpi.apiMetric);
      if (rawValue === null) {
        continue;
      }
      const value = Number(rawValue) * (kpi.unit === "ratio" ? scale : 1);
      if (!Number.isFinite(value)) {
        continue;
      }
      const point: KpiPoint = { kpi: kpi.id, app, date, value, dims: { ...dims } };
      if (users !== undefined && Number.isFinite(users)) {
        point.users = users;
      }
      if (kpi.rolling28dMetric !== undefined) {
        const rawRolling = metricValue(row, kpi.rolling28dMetric);
        if (rawRolling !== null) {
          const rolling28d = Number(rawRolling) * scale;
          if (Number.isFinite(rolling28d)) {
            point.rolling28d = rolling28d;
          }
        }
      }
      points.push(point);
    }
  }
  return points;
}

export async function queryKpis(
  client: GoogleClient,
  options: QueryKpisOptions,
): Promise<KpiPoint[]> {
  const groups = new Map<string, KpiDef[]>();
  for (const kpi of options.kpis) {
    const group = groups.get(kpi.metricSet);
    if (group === undefined) {
      groups.set(kpi.metricSet, [kpi]);
    } else {
      group.push(kpi);
    }
  }

  const filter = renderFilter(options.filter);
  const points: KpiPoint[] = [];

  for (const [metricSet, group] of groups) {
    const metricNames: string[] = [];
    for (const kpi of group) {
      metricNames.push(kpi.apiMetric);
      if (kpi.rolling28dMetric !== undefined) {
        metricNames.push(kpi.rolling28dMetric);
      }
    }
    metricNames.push("distinctUsers");
    const ratioMetrics = ratioMetricNames(group);
    let pageToken: string | undefined;
    do {
      const body: MetricSetQueryBody = {
        metrics: Array.from(new Set(metricNames)),
        dimensions: options.breakdown === undefined ? [] : [options.breakdown],
        timelineSpec: buildTimeline(options.from, options.to, options.granularity),
        userCohort: options.cohort ?? "OS_PUBLIC",
        pageSize: 10_000,
      };
      if (filter !== undefined) {
        body.filter = filter;
      }
      if (pageToken !== undefined) {
        body.pageToken = pageToken;
      }

      const response = await client.request<MetricSetQueryResponse>({
        method: "POST",
        url: `${BASE_URL}/apps/${encodeURIComponent(options.app)}/${metricSet}:query`,
        body,
      });
      const rows = response.rows ?? [];
      const percent = responseUsesPercent(rows, ratioMetrics);
      if (
        percent &&
        options.notes !== undefined &&
        !options.notes.includes(PERCENT_CONVERTED_NOTE)
      ) {
        options.notes.push(PERCENT_CONVERTED_NOTE);
      }
      points.push(...mapRows(rows, group, options.app, options.granularity, percent));
      pageToken = response.nextPageToken;
    } while (pageToken !== undefined && pageToken !== "");
  }

  return points;
}

export type Freshness = Partial<Record<"DAILY" | "HOURLY", string>>;

type MetricSetResponse = {
  freshnessInfo?: {
    freshnesses?: Array<{
      aggregationPeriod?: string;
      latestEndTime?: GoogleDateTimeValue;
    }>;
  };
};

export async function getFreshness(
  client: GoogleClient,
  app: string,
  metricSet: string,
): Promise<Freshness> {
  const response = await client.request<MetricSetResponse>({
    method: "GET",
    url: `${BASE_URL}/apps/${encodeURIComponent(app)}/${metricSet}`,
  });
  const freshness: Freshness = {};
  for (const entry of response.freshnessInfo?.freshnesses ?? []) {
    if (entry.aggregationPeriod !== "DAILY" && entry.aggregationPeriod !== "HOURLY") {
      continue;
    }
    const date = googleDateString(entry.latestEndTime);
    if (date !== null) {
      freshness[entry.aggregationPeriod] = date;
    }
  }
  return freshness;
}

export function latestDataDate(freshness: Freshness, granularity: Granularity): string | null {
  if (granularity === "hourly") {
    return freshness.HOURLY ?? null;
  }
  const end = freshness.DAILY;
  return end === undefined ? null : shiftDate(end, -1);
}

export type AnomalyInfo = {
  metricSet: string;
  metric: string;
  value: number;
  dims: Record<string, string>;
  start: string;
  end: string;
};

export type ListAnomaliesOptions = {
  from?: string;
  pageSize?: number;
};

type RawAnomaly = {
  metricSet?: string;
  metric?: RawMetricValue;
  dimensions?: RawDimensionValue[];
  timelineSpec?: {
    startTime?: GoogleDateTimeValue;
    endTime?: GoogleDateTimeValue;
  };
};

type ListAnomaliesResponse = {
  anomalies?: RawAnomaly[];
  nextPageToken?: string;
};

function decimalNumber(value: string | undefined): number {
  if (value === undefined || value === "") {
    return 0;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function listAnomalies(
  client: GoogleClient,
  app: string,
  options: ListAnomaliesOptions,
): Promise<AnomalyInfo[]> {
  const anomalies: AnomalyInfo[] = [];
  let pageToken: string | undefined;
  do {
    const query: Record<string, string | number | undefined> = {
      pageSize: options.pageSize ?? 100,
    };
    if (options.from !== undefined) {
      query.filter = `activeBetween("${options.from}T00:00:00Z", UNBOUNDED)`;
    }
    if (pageToken !== undefined) {
      query.pageToken = pageToken;
    }
    const response = await client.request<ListAnomaliesResponse>({
      method: "GET",
      url: `${BASE_URL}/apps/${encodeURIComponent(app)}/anomalies`,
      query,
    });
    for (const anomaly of response.anomalies ?? []) {
      const dims: Record<string, string> = {};
      for (const dimension of anomaly.dimensions ?? []) {
        if (dimension.dimension === undefined) {
          continue;
        }
        const value = dimension.stringValue ?? dimension.int64Value;
        if (value !== undefined) {
          dims[dimension.dimension] = value;
        }
      }
      anomalies.push({
        metricSet: anomaly.metricSet ?? "",
        metric: anomaly.metric?.metric ?? "",
        value: decimalNumber(anomaly.metric?.decimalValue?.value),
        dims,
        start: googleDateString(anomaly.timelineSpec?.startTime) ?? "",
        end: googleDateString(anomaly.timelineSpec?.endTime) ?? "",
      });
    }
    pageToken = response.nextPageToken;
  } while (pageToken !== undefined && pageToken !== "");
  return anomalies;
}

export type IssueType = "CRASH" | "ANR";
export type IssueOrderBy = "users" | "reports";

export type SearchIssuesOptions = {
  from: string;
  to: string;
  type?: IssueType;
  orderBy: IssueOrderBy;
  limit: number;
};

export type IssueInfo = {
  id: string;
  type: string;
  cause: string;
  location: string;
  distinctUsers: number;
  errorReportCount: number;
  firstVersion: string | null;
  lastVersion: string | null;
  uri: string | null;
};

type RawIssue = {
  name?: string;
  type?: string;
  cause?: string;
  location?: string;
  distinctUsers?: string;
  errorReportCount?: string;
  firstAppVersion?: { versionCode?: string };
  lastAppVersion?: { versionCode?: string };
  issueUri?: string;
};

type SearchIssuesResponse = {
  errorIssues?: RawIssue[];
  nextPageToken?: string;
};

function normalizeIssueType(type: string | undefined): string {
  if (type === "APPLICATION_NOT_RESPONDING") {
    return "ANR";
  }
  if (type === "CRASH" || type === "NON_FATAL") {
    return type;
  }
  return "UNKNOWN";
}

export async function searchIssues(
  client: GoogleClient,
  app: string,
  options: SearchIssuesOptions,
): Promise<IssueInfo[]> {
  const start = parseDate(options.from);
  const end = parseDate(shiftDate(options.to, 1));
  const orderBy = options.orderBy === "reports" ? "errorReportCount desc" : "distinctUsers desc";
  const query: Record<string, string | number | undefined> = {
    "interval.startTime.year": start.year,
    "interval.startTime.month": start.month,
    "interval.startTime.day": start.day,
    "interval.startTime.timeZone.id": DAILY_TIME_ZONE,
    "interval.endTime.year": end.year,
    "interval.endTime.month": end.month,
    "interval.endTime.day": end.day,
    "interval.endTime.timeZone.id": DAILY_TIME_ZONE,
    orderBy,
    pageSize: options.limit,
  };
  if (options.type !== undefined) {
    query.filter = `errorIssueType = ${options.type}`;
  }

  const response = await client.request<SearchIssuesResponse>({
    method: "GET",
    url: `${BASE_URL}/apps/${encodeURIComponent(app)}/errorIssues:search`,
    query,
  });

  return (response.errorIssues ?? []).map((issue) => ({
    id: issue.name ?? "",
    type: normalizeIssueType(issue.type),
    cause: issue.cause ?? "",
    location: issue.location ?? "",
    distinctUsers: decimalNumber(issue.distinctUsers),
    errorReportCount: decimalNumber(issue.errorReportCount),
    firstVersion: issue.firstAppVersion?.versionCode ?? null,
    lastVersion: issue.lastAppVersion?.versionCode ?? null,
    uri: issue.issueUri ?? null,
  }));
}
