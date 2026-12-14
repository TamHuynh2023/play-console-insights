import { describe, expect, it } from "vitest";
import { getKpi, type KpiDef } from "../src/catalog.js";
import { summarize, type KpiPoint } from "../src/kpi.js";

function point(
  kpi: string,
  date: string,
  value: number,
  users?: number,
  dims: Record<string, string> = {},
): KpiPoint {
  const result: KpiPoint = { kpi, app: "com.example.app", date, value, dims };
  if (users !== undefined) {
    result.users = users;
  }
  return result;
}

const crashRate = getKpi("user_perceived_crash_rate");

describe("summarize", () => {
  it("weights averages by users when every point has users", () => {
    const summary = summarize(
      crashRate,
      [
        point(crashRate.id, "2026-12-10", 0.01, 100),
        point(crashRate.id, "2026-12-11", 0.03, 300),
      ],
      [point(crashRate.id, "2026-12-09", 0.02, 100)],
    );
    expect(summary.average).toBeCloseTo(0.025, 10);
    expect(summary.previousAverage).toBeCloseTo(0.02, 10);
    expect(summary.latest).toBeCloseTo(0.03, 10);
    expect(summary.delta).toBeCloseTo(0.005, 10);
    expect(summary.deltaPct).toBeCloseTo(25, 10);
    expect(summary.trend).toBe("worse");
    expect(summary.status).toBe("over_threshold");
  });

  it("uses a plain mean when any point lacks users", () => {
    const summary = summarize(
      crashRate,
      [point(crashRate.id, "2026-12-10", 0.01), point(crashRate.id, "2026-12-11", 0.03)],
      [],
    );
    expect(summary.average).toBeCloseTo(0.02, 10);
  });

  it("uses a plain mean for count KPIs even when users is present", () => {
    const activeUsers = getKpi("daily_active_users_vitals");
    const summary = summarize(
      activeUsers,
      [
        point(activeUsers.id, "2026-12-10", 100, 10),
        point(activeUsers.id, "2026-12-11", 300, 30),
      ],
      [],
    );
    expect(summary.average).toBe(200);
    expect(summary.status).toBe("no_threshold");
  });

  it("ignores slices with dimensions", () => {
    const summary = summarize(
      crashRate,
      [
        point(crashRate.id, "2026-12-10", 0.01),
        point(crashRate.id, "2026-12-11", 0.5, undefined, { countryCode: "US" }),
      ],
      [],
    );
    expect(summary.average).toBeCloseTo(0.01, 10);
    expect(summary.latest).toBeCloseTo(0.01, 10);
  });

  it("reports no_data when there are no overall points", () => {
    const summary = summarize(crashRate, [], []);
    expect(summary.status).toBe("no_data");
    expect(summary.average).toBeNull();
    expect(summary.latest).toBeNull();
    expect(summary.delta).toBeNull();
    expect(summary.trend).toBe("unknown");
  });

  it("reports no_threshold for KPIs without a threshold", () => {
    const withoutThreshold: KpiDef = getKpi("crash_rate");
    const summary = summarize(
      withoutThreshold,
      [point(withoutThreshold.id, "2026-12-11", 0.02)],
      [],
    );
    expect(summary.threshold).toBeNull();
    expect(summary.status).toBe("no_threshold");
  });

  it("reports ok below the threshold", () => {
    const summary = summarize(
      crashRate,
      [point(crashRate.id, "2026-12-11", 0.0091)],
      [point(crashRate.id, "2026-12-10", 0.0092)],
    );
    expect(summary.status).toBe("ok");
    expect(summary.trend).toBe("flat");
  });

  it("reports better and worse relative to betterWhen", () => {
    const better = summarize(
      crashRate,
      [point(crashRate.id, "2026-12-11", 0.009)],
      [point(crashRate.id, "2026-12-10", 0.01)],
    );
    expect(better.trend).toBe("better");

    const higher = getKpi("daily_active_users_vitals");
    const moreUsers = summarize(
      higher,
      [point(higher.id, "2026-12-11", 120)],
      [point(higher.id, "2026-12-10", 100)],
    );
    expect(moreUsers.trend).toBe("better");
  });

  it("treats stock KPIs as levels with no total and a latest-to-latest delta", () => {
    const active = getKpi("active_device_installs");
    const summary = summarize(
      active,
      [
        point(active.id, "2026-12-10", 42000),
        point(active.id, "2026-12-11", 43000),
      ],
      [point(active.id, "2026-12-09", 40000)],
    );
    expect(summary.total).toBeNull();
    expect(summary.latest).toBe(43000);
    expect(summary.average).toBe(42500);
    expect(summary.previousAverage).toBe(40000);
    expect(summary.delta).toBe(3000);
    expect(summary.deltaPct).toBeCloseTo(7.5, 10);
    expect(summary.trend).toBe("better");
    expect(summary.status).toBe("no_threshold");
  });

  it("compares the 28-day value with the threshold when it is present", () => {
    const latest = point(crashRate.id, "2026-12-11", 0.01);
    latest.rolling28d = 0.0112;
    const summary = summarize(crashRate, [latest], []);
    expect(summary.latest).toBeCloseTo(0.01, 10);
    expect(summary.rolling28d).toBeCloseTo(0.0112, 10);
    expect(summary.status).toBe("over_threshold");

    const under = point(crashRate.id, "2026-12-11", 0.0105);
    under.rolling28d = 0.0108;
    expect(summarize(crashRate, [under], []).status).toBe("ok");
  });

  it("uses the per-device threshold when asked", () => {
    const summary = summarize(
      crashRate,
      [point(crashRate.id, "2026-12-11", 0.05)],
      [],
      { perDevice: true },
    );
    expect(summary.threshold).toBe(0.08);
    expect(summary.status).toBe("ok");

    const overall = summarize(crashRate, [point(crashRate.id, "2026-12-11", 0.05)], []);
    expect(overall.threshold).toBe(0.0109);
    expect(overall.status).toBe("over_threshold");
  });

  it("has a null deltaPct and unknown trend when the previous average is zero", () => {
    const summary = summarize(
      crashRate,
      [point(crashRate.id, "2026-12-11", 0.01)],
      [point(crashRate.id, "2026-12-10", 0)],
    );
    expect(summary.delta).toBeCloseTo(0.01, 10);
    expect(summary.deltaPct).toBeNull();
    expect(summary.trend).toBe("unknown");
  });
});
