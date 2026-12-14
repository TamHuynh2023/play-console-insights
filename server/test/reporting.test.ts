import { describe, expect, it } from "vitest";
import { getKpi } from "../src/catalog.js";
import type { GoogleClient, GoogleRequest } from "../src/http.js";
import {
  getFreshness,
  latestDataDate,
  listAnomalies,
  queryKpis,
  renderFilter,
  searchApps,
  searchIssues,
} from "../src/reporting.js";

class MockClient implements GoogleClient {
  readonly requests: GoogleRequest[] = [];
  private readonly responses: unknown[];

  constructor(responses: unknown[]) {
    this.responses = responses;
  }

  async request<T>(req: GoogleRequest): Promise<T> {
    this.requests.push(req);
    const index = Math.min(this.requests.length - 1, this.responses.length - 1);
    return this.responses[index] as T;
  }

  async requestBytes(req: GoogleRequest): Promise<Uint8Array> {
    this.requests.push(req);
    throw new Error("requestBytes is not used in these tests.");
  }
}

type RecordedBody = {
  metrics: string[];
  dimensions: string[];
  timelineSpec: {
    aggregationPeriod: string;
    startTime: Record<string, unknown>;
    endTime: Record<string, unknown>;
  };
  filter?: string;
  userCohort: string;
  pageSize: number;
  pageToken?: string;
};

describe("queryKpis", () => {
  it("groups two KPIs of one metric set into one POST with an exclusive LA timeline", async () => {
    const client = new MockClient([
      {
        rows: [
          {
            aggregationPeriod: "DAILY",
            startTime: {
              year: 2026,
              month: 12,
              day: 10,
              timeZone: { id: "America/Los_Angeles" },
            },
            dimensions: [],
            metrics: [
              { metric: "userPerceivedCrashRate", decimalValue: { value: "0.011" } },
              { metric: "crashRate", decimalValue: { value: "0.014" } },
              { metric: "distinctUsers", decimalValue: { value: "100000" } },
            ],
          },
        ],
      },
    ]);

    const points = await queryKpis(client, {
      app: "com.example.app",
      kpis: [getKpi("user_perceived_crash_rate"), getKpi("crash_rate")],
      from: "2026-11-14",
      to: "2026-12-11",
      granularity: "daily",
      filter: { countryCode: "US", versionCode: "1252" },
    });

    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]?.method).toBe("POST");
    expect(client.requests[0]?.url).toBe(
      "https://playdeveloperreporting.googleapis.com/v1beta1/apps/com.example.app/crashRateMetricSet:query",
    );

    const body = client.requests[0]?.body as RecordedBody | undefined;
    expect(body?.metrics).toEqual([
      "userPerceivedCrashRate",
      "userPerceivedCrashRate28dUserWeighted",
      "crashRate",
      "distinctUsers",
    ]);
    expect(body?.dimensions).toEqual([]);
    expect(body?.timelineSpec).toEqual({
      aggregationPeriod: "DAILY",
      startTime: {
        year: 2026,
        month: 11,
        day: 14,
        timeZone: { id: "America/Los_Angeles" },
      },
      endTime: {
        year: 2026,
        month: 12,
        day: 12,
        timeZone: { id: "America/Los_Angeles" },
      },
    });
    expect(body?.filter).toBe('countryCode = "US" AND versionCode = 1252');
    expect(body?.userCohort).toBe("OS_PUBLIC");
    expect(body?.pageSize).toBe(10000);

    const crash = points.find((entry) => entry.kpi === "user_perceived_crash_rate");
    expect(crash).toMatchObject({
      app: "com.example.app",
      date: "2026-12-10",
      value: 0.011,
      users: 100000,
      dims: {},
    });
    const raw = points.find((entry) => entry.kpi === "crash_rate");
    expect(raw?.value).toBe(0.014);
  });

  it("builds an hourly UTC timeline", async () => {
    const client = new MockClient([{ rows: [] }]);
    await queryKpis(client, {
      app: "com.example.app",
      kpis: [getKpi("user_perceived_crash_rate")],
      from: "2026-12-01",
      to: "2026-12-02",
      granularity: "hourly",
    });
    const body = client.requests[0]?.body as RecordedBody | undefined;
    expect(body?.timelineSpec).toEqual({
      aggregationPeriod: "HOURLY",
      startTime: { year: 2026, month: 12, day: 1, hours: 0, timeZone: { id: "UTC" } },
      endTime: { year: 2026, month: 12, day: 3, hours: 0, timeZone: { id: "UTC" } },
    });
  });

  it("maps breakdown dimensions to strings", async () => {
    const client = new MockClient([
      {
        rows: [
          {
            aggregationPeriod: "DAILY",
            startTime: { year: 2026, month: 12, day: 10 },
            dimensions: [
              { dimension: "countryCode", stringValue: "US" },
              { dimension: "versionCode", int64Value: "1252" },
            ],
            metrics: [
              { metric: "userPerceivedCrashRate", decimalValue: { value: "0.012" } },
              { metric: "distinctUsers", decimalValue: { value: "900" } },
            ],
          },
        ],
      },
    ]);
    const points = await queryKpis(client, {
      app: "com.example.app",
      kpis: [getKpi("user_perceived_crash_rate")],
      from: "2026-12-10",
      to: "2026-12-10",
      granularity: "daily",
      breakdown: "countryCode",
    });
    expect(points[0]?.dims).toEqual({ countryCode: "US", versionCode: "1252" });
    expect(points[0]?.users).toBe(900);
  });

  it("follows nextPageToken", async () => {
    const client = new MockClient([
      {
        rows: [
          {
            aggregationPeriod: "DAILY",
            startTime: { year: 2026, month: 12, day: 10 },
            dimensions: [],
            metrics: [{ metric: "userPerceivedCrashRate", decimalValue: { value: "0.01" } }],
          },
        ],
        nextPageToken: "next-page",
      },
      {
        rows: [
          {
            aggregationPeriod: "DAILY",
            startTime: { year: 2026, month: 12, day: 11 },
            dimensions: [],
            metrics: [{ metric: "userPerceivedCrashRate", decimalValue: { value: "0.02" } }],
          },
        ],
      },
    ]);
    const points = await queryKpis(client, {
      app: "com.example.app",
      kpis: [getKpi("user_perceived_crash_rate")],
      from: "2026-12-10",
      to: "2026-12-11",
      granularity: "daily",
    });
    expect(points).toHaveLength(2);
    expect(client.requests).toHaveLength(2);
    expect((client.requests[1]?.body as RecordedBody | undefined)?.pageToken).toBe("next-page");
  });

  it("keeps fraction-shaped ratio values and adds no note", async () => {
    const client = new MockClient([
      {
        rows: [
          {
            aggregationPeriod: "DAILY",
            startTime: { year: 2026, month: 12, day: 10 },
            dimensions: [],
            metrics: [
              { metric: "userPerceivedCrashRate", decimalValue: { value: "0.012" } },
              {
                metric: "userPerceivedCrashRate28dUserWeighted",
                decimalValue: { value: "0.011" },
              },
              { metric: "distinctUsers", decimalValue: { value: "1000" } },
            ],
          },
        ],
      },
    ]);
    const notes: string[] = [];
    const points = await queryKpis(client, {
      app: "com.example.app",
      kpis: [getKpi("user_perceived_crash_rate")],
      from: "2026-12-10",
      to: "2026-12-10",
      granularity: "daily",
      notes,
    });
    expect(points[0]?.value).toBeCloseTo(0.012, 10);
    expect(points[0]?.rolling28d).toBeCloseTo(0.011, 10);
    expect(notes).toEqual([]);
  });

  it("treats a percent-shaped response as percentages and notes the conversion", async () => {
    const client = new MockClient([
      {
        rows: [
          {
            aggregationPeriod: "DAILY",
            startTime: { year: 2026, month: 12, day: 10 },
            dimensions: [],
            metrics: [
              { metric: "userPerceivedCrashRate", decimalValue: { value: "1.2" } },
              {
                metric: "userPerceivedCrashRate28dUserWeighted",
                decimalValue: { value: "1.1" },
              },
              { metric: "distinctUsers", decimalValue: { value: "1000" } },
            ],
          },
        ],
      },
    ]);
    const notes: string[] = [];
    const points = await queryKpis(client, {
      app: "com.example.app",
      kpis: [getKpi("user_perceived_crash_rate")],
      from: "2026-12-10",
      to: "2026-12-10",
      granularity: "daily",
      notes,
    });
    expect(points[0]?.value).toBeCloseTo(0.012, 10);
    expect(points[0]?.rolling28d).toBeCloseTo(0.011, 10);
    expect(notes).toEqual(["Google returned percentages; converted."]);
  });
});

describe("renderFilter", () => {
  it("quotes strings but not versionCode or apiLevel", () => {
    expect(renderFilter({ countryCode: "US", apiLevel: "34", versionCode: "1252" })).toBe(
      'countryCode = "US" AND apiLevel = 34 AND versionCode = 1252',
    );
    expect(renderFilter({})).toBeUndefined();
  });
});

describe("searchApps", () => {
  it("follows pagination and returns package and display names", async () => {
    const client = new MockClient([
      {
        apps: [{ packageName: "com.example.app", displayName: "Example App" }],
        nextPageToken: "page-2",
      },
      { apps: [{ packageName: "com.example.two" }] },
    ]);
    const apps = await searchApps(client);
    expect(apps).toEqual([
      { packageName: "com.example.app", displayName: "Example App" },
      { packageName: "com.example.two", displayName: "com.example.two" },
    ]);
    expect(client.requests[1]?.query).toEqual({ pageToken: "page-2" });
  });
});

describe("getFreshness", () => {
  it("reads the latest end date per aggregation period", async () => {
    const client = new MockClient([
      {
        freshnessInfo: {
          freshnesses: [
            {
              aggregationPeriod: "DAILY",
              latestEndTime: { year: 2026, month: 12, day: 12 },
            },
            {
              aggregationPeriod: "HOURLY",
              latestEndTime: { year: 2026, month: 12, day: 12, hours: 8 },
            },
          ],
        },
      },
    ]);
    const freshness = await getFreshness(client, "com.example.app", "crashRateMetricSet");
    expect(freshness).toEqual({ DAILY: "2026-12-12", HOURLY: "2026-12-12" });
    expect(latestDataDate(freshness, "daily")).toBe("2026-12-11");
    expect(latestDataDate(freshness, "hourly")).toBe("2026-12-12");
    expect(client.requests[0]?.url).toBe(
      "https://playdeveloperreporting.googleapis.com/v1beta1/apps/com.example.app/crashRateMetricSet",
    );
  });
});

describe("listAnomalies", () => {
  it("sends the activeBetween filter and maps anomaly fields", async () => {
    const client = new MockClient([
      {
        anomalies: [
          {
            metricSet: "crashRateMetricSet",
            timelineSpec: {
              startTime: { year: 2026, month: 12, day: 9 },
              endTime: { year: 2026, month: 12, day: 12 },
            },
            dimensions: [{ dimension: "countryCode", stringValue: "US" }],
            metric: { metric: "userPerceivedCrashRate", decimalValue: { value: "0.0122" } },
          },
        ],
      },
    ]);
    const anomalies = await listAnomalies(client, "com.example.app", {
      from: "2026-11-16",
      pageSize: 10,
    });
    expect(client.requests[0]?.query).toMatchObject({
      filter: 'activeBetween("2026-11-16T00:00:00Z", UNBOUNDED)',
      pageSize: 10,
    });
    expect(anomalies).toEqual([
      {
        metricSet: "crashRateMetricSet",
        metric: "userPerceivedCrashRate",
        value: 0.0122,
        dims: { countryCode: "US" },
        start: "2026-12-09",
        end: "2026-12-12",
      },
    ]);
  });
});

describe("searchIssues", () => {
  it("maps interval query parameters, filter, orderBy and issues", async () => {
    const client = new MockClient([
      {
        errorIssues: [
          {
            name: "apps/com.example.app/errorIssues/anr-one",
            type: "APPLICATION_NOT_RESPONDING",
            cause: "Input dispatching timed out",
            location: "com.example.app.FeedFragment.onResume",
            distinctUsers: "2140",
            errorReportCount: "2675",
            firstAppVersion: { versionCode: "1210" },
            lastAppVersion: { versionCode: "1252" },
            issueUri: "https://play.google.com/console/example",
          },
        ],
      },
    ]);
    const issues = await searchIssues(client, "com.example.app", {
      from: "2026-12-01",
      to: "2026-12-07",
      type: "ANR",
      orderBy: "reports",
      limit: 5,
    });
    expect(client.requests[0]?.query).toMatchObject({
      "interval.startTime.year": 2026,
      "interval.startTime.month": 12,
      "interval.startTime.day": 1,
      "interval.startTime.timeZone.id": "America/Los_Angeles",
      "interval.endTime.year": 2026,
      "interval.endTime.month": 12,
      "interval.endTime.day": 8,
      "interval.endTime.timeZone.id": "America/Los_Angeles",
      filter: "errorIssueType = ANR",
      orderBy: "errorReportCount desc",
      pageSize: 5,
    });
    expect(issues).toEqual([
      {
        id: "apps/com.example.app/errorIssues/anr-one",
        type: "ANR",
        cause: "Input dispatching timed out",
        location: "com.example.app.FeedFragment.onResume",
        distinctUsers: 2140,
        errorReportCount: 2675,
        firstVersion: "1210",
        lastVersion: "1252",
        uri: "https://play.google.com/console/example",
      },
    ]);
  });
});
