export type Source = "reporting";
export type Unit = "ratio" | "count" | "bytes";

export type KpiDef = {
  id: string;
  label: string;
  source: Source;
  metricSet: string;
  apiMetric: string;
  unit: Unit;
  betterWhen: "lower" | "higher";
  granularities: ("daily" | "hourly")[];
  badBehaviorThreshold?: number;
  description: string;
};

const reportingSource: Source = "reporting";

export const KPI_CATALOG: readonly KpiDef[] = [
  {
    id: "user_perceived_crash_rate",
    label: "User-perceived crash rate",
    source: reportingSource,
    metricSet: "crashRateMetricSet",
    apiMetric: "userPerceivedCrashRate",
    unit: "ratio",
    betterWhen: "lower",
    granularities: ["daily", "hourly"],
    badBehaviorThreshold: 0.0109,
    description: "Share of active users who saw the app crash while using it.",
  },
  {
    id: "crash_rate",
    label: "Crash rate",
    source: reportingSource,
    metricSet: "crashRateMetricSet",
    apiMetric: "crashRate",
    unit: "ratio",
    betterWhen: "lower",
    granularities: ["daily", "hourly"],
    description: "Share of active users who experienced at least one crash.",
  },
  {
    id: "user_perceived_anr_rate",
    label: "User-perceived ANR rate",
    source: reportingSource,
    metricSet: "anrRateMetricSet",
    apiMetric: "userPerceivedAnrRate",
    unit: "ratio",
    betterWhen: "lower",
    granularities: ["daily", "hourly"],
    badBehaviorThreshold: 0.0047,
    description: "Share of active users who saw the app become unresponsive while using it.",
  },
  {
    id: "anr_rate",
    label: "ANR rate",
    source: reportingSource,
    metricSet: "anrRateMetricSet",
    apiMetric: "anrRate",
    unit: "ratio",
    betterWhen: "lower",
    granularities: ["daily", "hourly"],
    description: "Share of active users who experienced at least one ANR.",
  },
  {
    id: "slow_start_rate",
    label: "Slow start rate",
    source: reportingSource,
    metricSet: "slowStartRateMetricSet",
    apiMetric: "slowStartRate",
    unit: "ratio",
    betterWhen: "lower",
    granularities: ["daily"],
    description: "Share of active users who saw the app take too long to become interactive.",
  },
  {
    id: "slow_rendering_rate_30fps",
    label: "Slow rendering rate (30 fps)",
    source: reportingSource,
    metricSet: "slowRenderingRateMetricSet",
    apiMetric: "slowRenderingRate30Fps",
    unit: "ratio",
    betterWhen: "lower",
    granularities: ["daily"],
    description: "Share of active users who saw frames render below 30 fps.",
  },
  {
    id: "excessive_wakeup_rate",
    label: "Excessive wakeup rate",
    source: reportingSource,
    metricSet: "excessiveWakeupRateMetricSet",
    apiMetric: "excessiveWakeupRate",
    unit: "ratio",
    betterWhen: "lower",
    granularities: ["daily"],
    description: "Share of active users who saw excessive wakeups while the app was not active.",
  },
  {
    id: "stuck_background_wakelock_rate",
    label: "Stuck background wakelock rate",
    source: reportingSource,
    metricSet: "stuckBackgroundWakelockRateMetricSet",
    apiMetric: "stuckBgWakelockRate",
    unit: "ratio",
    betterWhen: "lower",
    granularities: ["daily"],
    description: "Share of active users whose device held a wakelock while the app ran in the background.",
  },
  {
    id: "user_perceived_lmk_rate",
    label: "User-perceived LMK rate",
    source: reportingSource,
    metricSet: "lmkRateMetricSet",
    apiMetric: "userPerceivedLmkRate",
    unit: "ratio",
    betterWhen: "lower",
    granularities: ["daily"],
    description: "Share of active users whose app was killed by the low-memory killer while in use.",
  },
  {
    id: "error_report_count",
    label: "Error report count",
    source: reportingSource,
    metricSet: "errorCountMetricSet",
    apiMetric: "errorReportCount",
    unit: "count",
    betterWhen: "lower",
    granularities: ["daily"],
    description: "Number of crash and ANR error reports received.",
  },
  {
    id: "daily_active_users_vitals",
    label: "Daily active users",
    source: reportingSource,
    metricSet: "crashRateMetricSet",
    apiMetric: "distinctUsers",
    unit: "count",
    betterWhen: "higher",
    granularities: ["daily", "hourly"],
    description: "Active users counted by Android vitals for the aggregation period.",
  },
];

export function getKpi(id: string): KpiDef {
  const def = KPI_CATALOG.find((kpi) => kpi.id === id);
  if (def === undefined) {
    const ids = KPI_CATALOG.map((kpi) => kpi.id).join(", ");
    throw new Error(`Unknown KPI "${id}". Valid ids: ${ids}.`);
  }
  return def;
}

export const REPORTING_DIMENSIONS = [
  "versionCode",
  "apiLevel",
  "countryCode",
  "deviceModel",
  "deviceBrand",
  "deviceType",
  "deviceRamBucket",
] as const;

export type ReportingDimension = (typeof REPORTING_DIMENSIONS)[number];
