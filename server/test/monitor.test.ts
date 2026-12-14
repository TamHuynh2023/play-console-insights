import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getKpi } from "../src/catalog.js";
import { FixtureClient } from "../src/http.js";
import type { KpiPoint } from "../src/kpi.js";
import { evaluateWatch } from "../src/monitor.js";
import { queryKpis } from "../src/reporting.js";

const fixturesDir = fileURLToPath(new URL("./fixtures", import.meta.url));

const WATCH = {
  app: "com.example.app",
  versionCode: 1252,
  previousVersionCode: 1240,
};

function point(
  kpi: string,
  versionCode: number,
  value: number,
  users?: number,
): KpiPoint {
  const result: KpiPoint = {
    kpi,
    app: "com.example.app",
    date: "2026-12-14T00:00Z",
    value,
    dims: { versionCode: String(versionCode) },
  };
  if (users !== undefined) {
    result.users = users;
  }
  return result;
}

describe("evaluateWatch", () => {
  it("alerts from fixture data when the watched version is over the threshold", async () => {
    const client = new FixtureClient(fixturesDir);
    const points = await queryKpis(client, {
      app: "com.example.breakdown",
      kpis: [getKpi("user_perceived_crash_rate")],
      from: "2026-12-13",
      to: "2026-12-14",
      granularity: "hourly",
      breakdown: "versionCode",
    });
    const result = evaluateWatch(points, {
      app: "com.example.breakdown",
      versionCode: 1252,
      previousVersionCode: 1240,
    });
    expect(result.state).toBe("alert");
    expect(result.line).toBe(
      "[play-console-insights] com.example.breakdown v1252: crash 1.18% vs v1240 0.78% (threshold 1.09%) - consider halting the rollout",
    );
  });

  it("stays normal below the threshold and within 30% of the previous version", () => {
    const result = evaluateWatch(
      [
        point("user_perceived_crash_rate", 1252, 0.009, 1000),
        point("user_perceived_crash_rate", 1240, 0.0085, 1000),
      ],
      WATCH,
    );
    expect(result.state).toBe("normal");
    expect(result.line).toBe(
      "[play-console-insights] com.example.app v1252: back to normal",
    );
  });

  it("alerts when the watched version is more than 30% worse than the previous one", () => {
    const result = evaluateWatch(
      [
        point("user_perceived_crash_rate", 1252, 0.0105, 1000),
        point("user_perceived_crash_rate", 1240, 0.008, 1000),
      ],
      WATCH,
    );
    expect(result.state).toBe("alert");
    expect(result.line).toBe(
      "[play-console-insights] com.example.app v1252: crash 1.05% vs v1240 0.80% (threshold 1.09%) - consider halting the rollout",
    );
  });

  it("uses the ANR threshold when ANR is the breached metric", () => {
    const result = evaluateWatch(
      [
        point("user_perceived_anr_rate", 1252, 0.006, 1000),
        point("user_perceived_anr_rate", 1240, 0.004, 1000),
      ],
      WATCH,
    );
    expect(result.state).toBe("alert");
    expect(result.line).toBe(
      "[play-console-insights] com.example.app v1252: anr 0.60% vs v1240 0.40% (threshold 0.47%) - consider halting the rollout",
    );
  });

  it("weights hourly values by users", () => {
    const result = evaluateWatch(
      [
        point("user_perceived_crash_rate", 1252, 0.02, 100),
        point("user_perceived_crash_rate", 1252, 0.009, 900),
      ],
      { app: "com.example.app", versionCode: 1252 },
    );
    expect(result.state).toBe("normal");
  });

  it("reports back to normal after recovery", () => {
    const result = evaluateWatch(
      [point("user_perceived_crash_rate", 1252, 0.005, 1000)],
      WATCH,
    );
    expect(result).toEqual({
      state: "normal",
      line: "[play-console-insights] com.example.app v1252: back to normal",
    });
  });

  it("reports normal when there is no data for the watched version", () => {
    const result = evaluateWatch([], WATCH);
    expect(result.state).toBe("normal");
  });
});
