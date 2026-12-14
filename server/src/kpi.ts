import type { KpiDef, Unit } from "./catalog.js";

export type KpiPoint = {
  kpi: string;
  app: string;
  date: string;
  value: number;
  dims: Record<string, string>;
  users?: number;
  currency?: string;
  rolling28d?: number;
};

export type KpiSummary = {
  kpi: string;
  unit: Unit;
  latest: number | null;
  rolling28d: number | null;
  average: number | null;
  total: number | null;
  previousAverage: number | null;
  delta: number | null;
  deltaPct: number | null;
  threshold: number | null;
  status: "ok" | "over_threshold" | "no_data" | "no_threshold";
  trend: "better" | "worse" | "flat" | "unknown";
};

function overallPoints(points: KpiPoint[]): KpiPoint[] {
  return points.filter((point) => Object.keys(point.dims).length === 0);
}

function mean(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function average(points: KpiPoint[], unit: Unit): number | null {
  if (points.length === 0) {
    return null;
  }
  const weighted = unit === "ratio" && points.every((point) => point.users !== undefined);
  if (!weighted) {
    return mean(points.map((point) => point.value));
  }
  const totalUsers = points.reduce((sum, point) => sum + (point.users ?? 0), 0);
  if (totalUsers <= 0) {
    return mean(points.map((point) => point.value));
  }
  const weightedTotal = points.reduce((sum, point) => sum + point.value * (point.users ?? 0), 0);
  return weightedTotal / totalUsers;
}

function total(points: KpiPoint[], unit: Unit): number | null {
  if (unit !== "count" && unit !== "currency") {
    return null;
  }
  if (points.length === 0) {
    return null;
  }
  return points.reduce((sum, point) => sum + point.value, 0);
}

function latestPoint(points: KpiPoint[]): KpiPoint | null {
  let latest: KpiPoint | null = null;
  for (const point of points) {
    if (latest === null || point.date > latest.date) {
      latest = point;
    }
  }
  return latest;
}

export function summarize(
  def: KpiDef,
  current: KpiPoint[],
  previous: KpiPoint[],
  options?: { perDevice?: boolean },
): KpiSummary {
  const currentOverall = overallPoints(current);
  const previousOverall = overallPoints(previous);
  const currentAverage = average(currentOverall, def.unit);
  const previousAverage = average(previousOverall, def.unit);
  const latest = latestPoint(currentOverall);
  const latestValue = latest?.value ?? null;
  const previousLatest = latestPoint(previousOverall)?.value ?? null;
  const rolling28d = latest?.rolling28d ?? null;
  let delta: number | null;
  let deltaPct: number | null;
  if (def.aggregation === "level") {
    delta = latestValue === null || previousLatest === null ? null : latestValue - previousLatest;
    deltaPct =
      delta === null || previousLatest === null || previousLatest === 0
        ? null
        : (delta / previousLatest) * 100;
  } else {
    delta =
      currentAverage === null || previousAverage === null
        ? null
        : currentAverage - previousAverage;
    deltaPct =
      delta === null || previousAverage === null || previousAverage === 0
        ? null
        : (delta / previousAverage) * 100;
  }

  let trend: KpiSummary["trend"] = "unknown";
  if (delta !== null && deltaPct !== null) {
    if (Math.abs(deltaPct) < 2) {
      trend = "flat";
    } else if (def.betterWhen === "lower") {
      trend = delta < 0 ? "better" : "worse";
    } else {
      trend = delta > 0 ? "better" : "worse";
    }
  }

  const threshold =
    options?.perDevice === true
      ? (def.perDeviceThreshold ?? def.badBehaviorThreshold ?? null)
      : (def.badBehaviorThreshold ?? null);
  let status: KpiSummary["status"];
  if (currentOverall.length === 0 || currentAverage === null) {
    status = "no_data";
  } else if (threshold === null) {
    status = "no_threshold";
  } else {
    status = (rolling28d ?? currentAverage) > threshold ? "over_threshold" : "ok";
  }

  return {
    kpi: def.id,
    unit: def.unit,
    latest: latestValue,
    rolling28d,
    average: currentAverage,
    total: def.aggregation === "sum" ? total(currentOverall, def.unit) : null,
    previousAverage,
    delta,
    deltaPct,
    threshold,
    status,
    trend,
  };
}
