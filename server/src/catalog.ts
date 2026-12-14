export type Source = "reporting" | "gcs_stats" | "gcs_finance";
export type Unit = "ratio" | "count" | "bytes" | "stars" | "currency";

export type KpiDef = {
  id: string;
  label: string;
  source: Source;
  metricSet: string;
  apiMetric: string;
  unit: Unit;
  aggregation: "sum" | "level" | "rate";
  betterWhen: "lower" | "higher";
  granularities: ("daily" | "hourly")[];
  dimensions: readonly string[];
  badBehaviorThreshold?: number;
  perDeviceThreshold?: number;
  rolling28dMetric?: string;
  description: string;
};

const reportingSource: Source = "reporting";
const statsSource: Source = "gcs_stats";
const financeSource: Source = "gcs_finance";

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

export const STATS_DIMENSIONS = ["country", "app_version", "traffic_source"] as const;

export const BREAKDOWN_DIMENSIONS = [
  ...REPORTING_DIMENSIONS,
  ...STATS_DIMENSIONS,
] as const;

type GcsKpiInput = {
  id: string;
  label: string;
  source: "gcs_stats" | "gcs_finance";
  unit: Unit;
  aggregation: "sum" | "level" | "rate";
  betterWhen: "lower" | "higher";
  dimensions: readonly string[];
  description: string;
};

function gcsKpi(input: GcsKpiInput): KpiDef {
  return {
    ...input,
    metricSet: "",
    apiMetric: "",
    granularities: ["daily"],
  };
}

const installDimensions = ["country", "app_version"];
const ratingDimensions = ["country", "app_version"];
const listingDimensions = ["country", "traffic_source"];
const revenueDimensions = ["country"];

export const KPI_CATALOG: readonly KpiDef[] = [
  {
    id: "user_perceived_crash_rate",
    label: "User-perceived crash rate",
    source: reportingSource,
    metricSet: "crashRateMetricSet",
    apiMetric: "userPerceivedCrashRate",
    unit: "ratio",
    aggregation: "rate",
    betterWhen: "lower",
    granularities: ["daily", "hourly"],
    dimensions: REPORTING_DIMENSIONS,
    badBehaviorThreshold: 0.0109,
    perDeviceThreshold: 0.08,
    rolling28dMetric: "userPerceivedCrashRate28dUserWeighted",
    description: "Share of active users who saw the app crash while using it.",
  },
  {
    id: "crash_rate",
    label: "Crash rate",
    source: reportingSource,
    metricSet: "crashRateMetricSet",
    apiMetric: "crashRate",
    unit: "ratio",
    aggregation: "rate",
    betterWhen: "lower",
    granularities: ["daily", "hourly"],
    dimensions: REPORTING_DIMENSIONS,
    description: "Share of active users who experienced at least one crash.",
  },
  {
    id: "user_perceived_anr_rate",
    label: "User-perceived ANR rate",
    source: reportingSource,
    metricSet: "anrRateMetricSet",
    apiMetric: "userPerceivedAnrRate",
    unit: "ratio",
    aggregation: "rate",
    betterWhen: "lower",
    granularities: ["daily", "hourly"],
    dimensions: REPORTING_DIMENSIONS,
    badBehaviorThreshold: 0.0047,
    perDeviceThreshold: 0.08,
    rolling28dMetric: "userPerceivedAnrRate28dUserWeighted",
    description: "Share of active users who saw the app become unresponsive while using it.",
  },
  {
    id: "anr_rate",
    label: "ANR rate",
    source: reportingSource,
    metricSet: "anrRateMetricSet",
    apiMetric: "anrRate",
    unit: "ratio",
    aggregation: "rate",
    betterWhen: "lower",
    granularities: ["daily", "hourly"],
    dimensions: REPORTING_DIMENSIONS,
    description: "Share of active users who experienced at least one ANR.",
  },
  {
    id: "slow_start_rate",
    label: "Slow start rate",
    source: reportingSource,
    metricSet: "slowStartRateMetricSet",
    apiMetric: "slowStartRate",
    unit: "ratio",
    aggregation: "rate",
    betterWhen: "lower",
    granularities: ["daily"],
    dimensions: REPORTING_DIMENSIONS,
    description: "Share of active users who saw the app take too long to become interactive.",
  },
  {
    id: "slow_rendering_rate_30fps",
    label: "Slow rendering rate (30 fps)",
    source: reportingSource,
    metricSet: "slowRenderingRateMetricSet",
    apiMetric: "slowRenderingRate30Fps",
    unit: "ratio",
    aggregation: "rate",
    betterWhen: "lower",
    granularities: ["daily"],
    dimensions: REPORTING_DIMENSIONS,
    description: "Share of active users who saw frames render below 30 fps.",
  },
  {
    id: "excessive_wakeup_rate",
    label: "Excessive wakeup rate",
    source: reportingSource,
    metricSet: "excessiveWakeupRateMetricSet",
    apiMetric: "excessiveWakeupRate",
    unit: "ratio",
    aggregation: "rate",
    betterWhen: "lower",
    granularities: ["daily"],
    dimensions: REPORTING_DIMENSIONS,
    description: "Share of active users who saw excessive wakeups while the app was not active.",
  },
  {
    id: "stuck_background_wakelock_rate",
    label: "Stuck background wakelock rate",
    source: reportingSource,
    metricSet: "stuckBackgroundWakelockRateMetricSet",
    apiMetric: "stuckBgWakelockRate",
    unit: "ratio",
    aggregation: "rate",
    betterWhen: "lower",
    granularities: ["daily"],
    dimensions: REPORTING_DIMENSIONS,
    description: "Share of active users whose device held a wakelock while the app ran in the background.",
  },
  {
    id: "user_perceived_lmk_rate",
    label: "User-perceived LMK rate",
    source: reportingSource,
    metricSet: "lmkRateMetricSet",
    apiMetric: "userPerceivedLmkRate",
    unit: "ratio",
    aggregation: "rate",
    betterWhen: "lower",
    granularities: ["daily"],
    dimensions: REPORTING_DIMENSIONS,
    description: "Share of active users whose app was killed by the low-memory killer while in use.",
  },
  {
    id: "error_report_count",
    label: "Error report count",
    source: reportingSource,
    metricSet: "errorCountMetricSet",
    apiMetric: "errorReportCount",
    unit: "count",
    aggregation: "sum",
    betterWhen: "lower",
    granularities: ["daily"],
    dimensions: REPORTING_DIMENSIONS,
    description: "Number of crash and ANR error reports received.",
  },
  {
    id: "daily_active_users_vitals",
    label: "Daily active users",
    source: reportingSource,
    metricSet: "crashRateMetricSet",
    apiMetric: "distinctUsers",
    unit: "count",
    aggregation: "level",
    betterWhen: "higher",
    granularities: ["daily", "hourly"],
    dimensions: REPORTING_DIMENSIONS,
    description: "Active users counted by Android vitals for the aggregation period.",
  },
  gcsKpi({
    id: "daily_device_installs",
    label: "Daily device installs",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Devices that installed the app for the first time on each day.",
  }),
  gcsKpi({
    id: "daily_device_uninstalls",
    label: "Daily device uninstalls",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "lower",
    dimensions: installDimensions,
    description: "Devices that removed the app on each day.",
  }),
  gcsKpi({
    id: "daily_user_installs",
    label: "Daily user installs",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Users who installed the app for the first time on each day.",
  }),
  gcsKpi({
    id: "daily_user_uninstalls",
    label: "Daily user uninstalls",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "lower",
    dimensions: installDimensions,
    description: "Users who uninstalled the app on each day.",
  }),
  gcsKpi({
    id: "daily_device_upgrades",
    label: "Daily device upgrades",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Devices that upgraded the app to a new version on each day.",
  }),
  gcsKpi({
    id: "active_device_installs",
    label: "Active device installs",
    source: statsSource,
    unit: "count",
    aggregation: "level",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Installs on active devices: devices with the app installed that were active on each day.",
  }),
  gcsKpi({
    id: "current_device_installs",
    label: "Current device installs",
    source: statsSource,
    unit: "count",
    aggregation: "level",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Devices with the app currently installed, as of each day.",
  }),
  gcsKpi({
    id: "current_user_installs",
    label: "Current user installs",
    source: statsSource,
    unit: "count",
    aggregation: "level",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Users with the app currently installed, as of each day.",
  }),
  gcsKpi({
    id: "total_user_installs",
    label: "Total user installs",
    source: statsSource,
    unit: "count",
    aggregation: "level",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Total installs by users, including repeat installs.",
  }),
  gcsKpi({
    id: "install_events",
    label: "Install events",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Legacy column, present only in older exports.",
  }),
  gcsKpi({
    id: "uninstall_events",
    label: "Uninstall events",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "lower",
    dimensions: installDimensions,
    description: "Legacy column, present only in older exports.",
  }),
  gcsKpi({
    id: "daily_crashes",
    label: "Daily crashes",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "lower",
    dimensions: ["app_version"],
    description: "Raw daily crash count from the Play Console crashes report, unlike the Android vitals crash rate.",
  }),
  gcsKpi({
    id: "daily_anrs",
    label: "Daily ANRs",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "lower",
    dimensions: ["app_version"],
    description: "Raw daily ANR count from the Play Console crashes report, unlike the Android vitals ANR rate.",
  }),
  gcsKpi({
    id: "daily_average_rating",
    label: "Daily average rating",
    source: statsSource,
    unit: "stars",
    aggregation: "rate",
    betterWhen: "higher",
    dimensions: ratingDimensions,
    description: "Average star rating users gave the app on each day.",
  }),
  gcsKpi({
    id: "total_average_rating",
    label: "Total average rating",
    source: statsSource,
    unit: "stars",
    aggregation: "level",
    betterWhen: "higher",
    dimensions: ratingDimensions,
    description: "Cumulative average star rating for the app.",
  }),
  gcsKpi({
    id: "store_listing_visitors",
    label: "Store listing visitors",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: listingDimensions,
    description: "People who visited the Play Store listing.",
  }),
  gcsKpi({
    id: "store_listing_acquisitions",
    label: "Store listing acquisitions",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: listingDimensions,
    description: "People who acquired the app after visiting the store listing.",
  }),
  gcsKpi({
    id: "store_listing_conversion_rate",
    label: "Store listing conversion rate",
    source: statsSource,
    unit: "ratio",
    aggregation: "rate",
    betterWhen: "higher",
    dimensions: listingDimensions,
    description: "Share of store listing visitors who acquired the app.",
  }),
  gcsKpi({
    id: "new_subscriptions",
    label: "New subscriptions",
    source: financeSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: ["country"],
    description: "Subscriptions started on each day, summed across products.",
  }),
  gcsKpi({
    id: "canceled_subscriptions",
    label: "Canceled subscriptions",
    source: financeSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "lower",
    dimensions: ["country"],
    description: "Subscriptions canceled on each day, summed across products.",
  }),
  gcsKpi({
    id: "active_subscriptions",
    label: "Active subscriptions",
    source: financeSource,
    unit: "count",
    aggregation: "level",
    betterWhen: "higher",
    dimensions: ["country"],
    description: "Active subscriptions on each day, summed across products.",
  }),
  gcsKpi({
    id: "revenue_net",
    label: "Net revenue",
    source: financeSource,
    unit: "currency",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: revenueDimensions,
    description: "Net revenue after fees, taxes and refunds.",
  }),
  gcsKpi({
    id: "revenue_gross",
    label: "Gross revenue",
    source: financeSource,
    unit: "currency",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: revenueDimensions,
    description: "Gross revenue from charges before fees, taxes and refunds.",
  }),
];

export function getKpi(id: string): KpiDef {
  const def = KPI_CATALOG.find((kpi) => kpi.id === id);
  if (def === undefined) {
    const ids = KPI_CATALOG.map((kpi) => kpi.id).join(", ");
    throw new Error(`Unknown KPI "${id}". Valid ids: ${ids}.`);
  }
  return def;
}
