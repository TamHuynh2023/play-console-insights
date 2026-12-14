// why: bundled CommonJS dependencies expect require, __dirname and __filename.
import { createRequire as __playInsightsCreateRequire } from 'node:module';
import { fileURLToPath as __playInsightsFileURLToPath } from 'node:url';
import { dirname as __playInsightsDirname } from 'node:path';
const require = __playInsightsCreateRequire(import.meta.url);
const __filename = __playInsightsFileURLToPath(import.meta.url);
const __dirname = __playInsightsDirname(__filename);
import "./chunks/chunk-ULITBZ6W.js";

// src/config.ts
import { homedir } from "node:os";
import path from "node:path";
var unsubstituted = /^\$\{[^}]+\}$/;
function clean(value) {
  if (value === void 0) {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed === "" || unsubstituted.test(trimmed)) {
    return null;
  }
  return trimmed;
}
function loadConfig(env) {
  return {
    serviceAccountKey: clean(env.CLAUDE_PLUGIN_OPTION_SERVICE_ACCOUNT_KEY),
    reportsBucket: clean(env.CLAUDE_PLUGIN_OPTION_REPORTS_BUCKET),
    defaultPackage: clean(env.CLAUDE_PLUGIN_OPTION_DEFAULT_PACKAGE),
    enableWrites: env.CLAUDE_PLUGIN_OPTION_ENABLE_WRITE_TOOLS === "true",
    fixturesDir: clean(env.PCI_FIXTURES),
    dataDir: clean(env.CLAUDE_PLUGIN_DATA)
  };
}
var DEFAULT_DATA_DIR = path.join(homedir(), ".play-console-insights");
function resolveDataDir(config) {
  return config.dataDir ?? DEFAULT_DATA_DIR;
}

// src/http.ts
import { readFile } from "node:fs/promises";
import path2 from "node:path";

// src/auth.ts
import { createSign } from "node:crypto";
var { z } = await import("./chunks/zod-RUUHAHRB.js");
var DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
var JWT_BEARER_GRANT = "urn:ietf:params:oauth:grant-type:jwt-bearer";
var TOKEN_LIFETIME_SECONDS = 3600;
var EXPIRY_MARGIN_MS = 6e4;
var INVALID_KEY_MESSAGE = "The service account key in the plugin settings isn't valid JSON key content.";
var serviceAccountSchema = z.object({
  type: z.literal("service_account"),
  client_email: z.string().min(1),
  private_key: z.string().min(1),
  token_uri: z.string().min(1).optional()
});
function isRecord(value) {
  return typeof value === "object" && value !== null;
}
function stringField(value, key) {
  if (!isRecord(value)) {
    return null;
  }
  const field = value[key];
  return typeof field === "string" && field !== "" ? field : null;
}
function numberField(value, key) {
  if (!isRecord(value)) {
    return null;
  }
  const field = value[key];
  return typeof field === "number" && Number.isFinite(field) ? field : null;
}
function invalidKeyError() {
  return new PlayApiError(401, INVALID_KEY_MESSAGE, hintForStatus(401));
}
function parseServiceAccountKey(value) {
  const trimmed = value.trim();
  const text = trimmed.startsWith("{") ? trimmed : Buffer.from(trimmed, "base64").toString("utf8").trim();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw invalidKeyError();
  }
  const result = serviceAccountSchema.safeParse(parsed);
  if (!result.success) {
    throw invalidKeyError();
  }
  return result.data;
}
function encodeJwtSegment(value) {
  return Buffer.from(value, "utf8").toString("base64url");
}
function signAssertion(account, scopes, issuedAt) {
  const header = encodeJwtSegment(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = encodeJwtSegment(
    JSON.stringify({
      iss: account.client_email,
      scope: scopes.join(" "),
      aud: account.token_uri ?? DEFAULT_TOKEN_URI,
      iat: issuedAt,
      exp: issuedAt + TOKEN_LIFETIME_SECONDS
    })
  );
  const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(account.private_key).toString("base64url");
  return `${header}.${claims}.${signature}`;
}
async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}
var ServiceAccountTokenSource = class {
  account;
  scopes;
  fetchImpl;
  now;
  cached = null;
  inflight = null;
  constructor(account, scopes, fetchImpl = fetch, now = () => Date.now()) {
    this.account = account;
    this.scopes = [...scopes];
    this.fetchImpl = fetchImpl;
    this.now = now;
  }
  async getToken() {
    const cached = this.cached;
    if (cached !== null && this.now() < cached.expiresAt) {
      return cached.token;
    }
    if (this.inflight !== null) {
      return this.inflight;
    }
    const inflight = this.fetchToken();
    this.inflight = inflight;
    try {
      return await inflight;
    } finally {
      if (this.inflight === inflight) {
        this.inflight = null;
      }
    }
  }
  invalidToken(message) {
    return new PlayApiError(401, message, hintForStatus(401));
  }
  async fetchToken() {
    const account = this.account;
    const requestedAt = this.now();
    const assertion = signAssertion(account, this.scopes, Math.floor(requestedAt / 1e3));
    const tokenUri = account.token_uri ?? DEFAULT_TOKEN_URI;
    let response;
    try {
      response = await this.fetchImpl(tokenUri, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: JWT_BEARER_GRANT,
          assertion
        }).toString()
      });
    } catch {
      throw this.invalidToken("Could not reach the Google token endpoint.");
    }
    const payload = await readJson(response);
    const error = stringField(payload, "error");
    const description = stringField(payload, "error_description");
    if (!response.ok || error === "invalid_grant") {
      const message = description ?? error ?? `The Google token endpoint failed with HTTP ${response.status}.`;
      if (response.status === 400 || response.status === 401 || error === "invalid_grant") {
        throw this.invalidToken(message);
      }
      throw new PlayApiError(response.status, message, "Google token endpoint error.");
    }
    const accessToken = stringField(payload, "access_token");
    if (accessToken === null) {
      throw this.invalidToken("The Google token endpoint returned no access token.");
    }
    const expiresIn = numberField(payload, "expires_in") ?? TOKEN_LIFETIME_SECONDS;
    this.cached = {
      token: accessToken,
      expiresAt: requestedAt + expiresIn * 1e3 - EXPIRY_MARGIN_MS
    };
    return accessToken;
  }
};

// src/http.ts
var PlayApiError = class extends Error {
  status;
  hint;
  constructor(status, message, hint) {
    super(message);
    this.name = "PlayApiError";
    this.status = status;
    this.hint = hint;
  }
};
function hintForStatus(status) {
  switch (status) {
    case 401:
      return "The service account key is invalid or revoked. Run /play-console-insights:setup.";
    case 403:
      return "This service account has no access to the app in Play Console (Users and permissions), or the API is not enabled in the Google Cloud project.";
    case 404:
      return "Unknown package name, or the app has no data for this metric yet.";
    default:
      return "Google Play API error.";
  }
}
function isRecord2(value) {
  return typeof value === "object" && value !== null;
}
async function buildApiError(response) {
  let message = `Google Play API request failed with HTTP ${response.status}.`;
  try {
    const payload = await response.json();
    if (isRecord2(payload) && isRecord2(payload.error) && typeof payload.error.message === "string") {
      message = payload.error.message;
    }
  } catch {
    message = `Google Play API request failed with HTTP ${response.status}.`;
  }
  return new PlayApiError(response.status, message, hintForStatus(response.status));
}
function buildUrl(url, query) {
  if (query === void 0) {
    return url;
  }
  const parsed = new URL(url);
  for (const [key, value] of Object.entries(query)) {
    if (value !== void 0) {
      parsed.searchParams.set(key, String(value));
    }
  }
  return parsed.toString();
}
function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
var AuthedClient = class {
  tokens;
  constructor(key) {
    this.tokens = new ServiceAccountTokenSource(key, [
      "https://www.googleapis.com/auth/playdeveloperreporting",
      "https://www.googleapis.com/auth/androidpublisher",
      "https://www.googleapis.com/auth/devstorage.read_only"
    ]);
  }
  async accessToken() {
    try {
      return await this.tokens.getToken();
    } catch (error) {
      if (error instanceof PlayApiError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : "Could not obtain an access token.";
      throw new PlayApiError(401, message, hintForStatus(401));
    }
  }
  async request(req) {
    const url = buildUrl(req.url, req.query);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const token = await this.accessToken();
      const headers = { authorization: `Bearer ${token}` };
      if (req.body !== void 0) {
        headers["content-type"] = "application/json";
      }
      const response = await fetch(url, {
        method: req.method,
        headers,
        body: req.body === void 0 ? void 0 : JSON.stringify(req.body)
      });
      if ((response.status === 429 || response.status >= 500) && attempt === 0) {
        await delay(1e3);
        continue;
      }
      if (!response.ok) {
        throw await buildApiError(response);
      }
      if (response.status === 204) {
        return void 0;
      }
      return await response.json();
    }
    throw new PlayApiError(500, "Google Play API request failed after a retry.", hintForStatus(500));
  }
  async requestBytes(req) {
    const url = buildUrl(req.url, req.query);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const token = await this.accessToken();
      const response = await fetch(url, {
        method: req.method,
        headers: { authorization: `Bearer ${token}` }
      });
      if ((response.status === 429 || response.status >= 500) && attempt === 0) {
        await delay(1e3);
        continue;
      }
      if (!response.ok) {
        throw await buildApiError(response);
      }
      return new Uint8Array(await response.arrayBuffer());
    }
    throw new PlayApiError(500, "Google Play API request failed after a retry.", hintForStatus(500));
  }
};
function hasErrnoCode(error, code) {
  return isRecord2(error) && error.code === code;
}
function jsonFixturePath(dir, method, url) {
  const relativePath = `${url.pathname.replace(/^\//, "")}.${method}.json`.replace(/:/g, "__");
  return path2.join(dir, url.hostname, relativePath);
}
function listingFixturePath(dir, url, prefix) {
  const match = /^\/storage\/v1\/b\/([^/]+)\/o$/.exec(url.pathname);
  if (match === null || match[1] === void 0) {
    return null;
  }
  const bucket = decodeURIComponent(match[1]);
  const segments = prefix.split("/").filter((segment) => segment !== "");
  return path2.join(dir, url.hostname, bucket, ...segments, "_listing.json");
}
function downloadFixturePath(dir, url) {
  if (url.hostname !== "storage.googleapis.com") {
    return null;
  }
  const match = /^\/storage\/v1\/b\/([^/]+)\/o\/(.+)$/.exec(url.pathname);
  if (match === null || match[1] === void 0 || match[2] === void 0) {
    return null;
  }
  const bucket = decodeURIComponent(match[1]);
  const objectName = decodeURIComponent(match[2]);
  return path2.join(dir, url.hostname, bucket, ...objectName.split("/"));
}
var FixtureClient = class {
  calls = [];
  dir;
  constructor(dir) {
    this.dir = dir;
  }
  async request(req) {
    this.calls.push(req);
    const url = new URL(req.url);
    const candidates = [jsonFixturePath(this.dir, req.method, url)];
    const prefix = req.query?.prefix;
    if (typeof prefix === "string") {
      const listing = listingFixturePath(this.dir, url, prefix);
      if (listing !== null) {
        candidates.push(listing);
      }
    }
    for (const file of candidates) {
      try {
        return JSON.parse(await readFile(file, "utf8"));
      } catch (error) {
        if (!hasErrnoCode(error, "ENOENT")) {
          throw error;
        }
      }
    }
    if (req.method === "DELETE") {
      return void 0;
    }
    throw new PlayApiError(
      404,
      `Fixture not found for ${req.method} ${req.url}.`,
      hintForStatus(404)
    );
  }
  async requestBytes(req) {
    this.calls.push(req);
    const url = new URL(req.url);
    const file = downloadFixturePath(this.dir, url);
    if (file === null) {
      throw new PlayApiError(
        404,
        `Fixture not found for ${req.method} ${req.url}.`,
        hintForStatus(404)
      );
    }
    try {
      return new Uint8Array(await readFile(file));
    } catch (error) {
      if (hasErrnoCode(error, "ENOENT")) {
        throw new PlayApiError(
          404,
          `Fixture not found for ${req.method} ${req.url}.`,
          hintForStatus(404)
        );
      }
      throw error;
    }
  }
};
var UnconfiguredClient = class {
  async request(_req) {
    throw new PlayApiError(
      401,
      "No service account key configured.",
      "No service account key configured. Run /play-console-insights:setup."
    );
  }
  async requestBytes(_req) {
    throw new PlayApiError(
      401,
      "No service account key configured.",
      "No service account key configured. Run /play-console-insights:setup."
    );
  }
};
var FailingClient = class {
  error;
  constructor(error) {
    this.error = error;
  }
  async request(_req) {
    throw this.error;
  }
  async requestBytes(_req) {
    throw this.error;
  }
};
function createClient(config) {
  if (config.fixturesDir !== null) {
    return new FixtureClient(config.fixturesDir);
  }
  if (config.serviceAccountKey !== null) {
    try {
      return new AuthedClient(parseServiceAccountKey(config.serviceAccountKey));
    } catch (error) {
      if (error instanceof PlayApiError) {
        return new FailingClient(error);
      }
      throw error;
    }
  }
  return new UnconfiguredClient();
}

// src/catalog.ts
var reportingSource = "reporting";
var statsSource = "gcs_stats";
var financeSource = "gcs_finance";
var REPORTING_DIMENSIONS = [
  "versionCode",
  "apiLevel",
  "countryCode",
  "deviceModel",
  "deviceBrand",
  "deviceType",
  "deviceRamBucket"
];
var STATS_DIMENSIONS = ["country", "app_version", "traffic_source"];
var BREAKDOWN_DIMENSIONS = [
  ...REPORTING_DIMENSIONS,
  ...STATS_DIMENSIONS
];
function gcsKpi(input) {
  return {
    ...input,
    metricSet: "",
    apiMetric: "",
    granularities: ["daily"]
  };
}
var installDimensions = ["country", "app_version"];
var ratingDimensions = ["country", "app_version"];
var listingDimensions = ["country", "traffic_source"];
var revenueDimensions = ["country"];
var KPI_CATALOG = [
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
    description: "Share of active users who saw the app crash while using it."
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
    description: "Share of active users who experienced at least one crash."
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
    badBehaviorThreshold: 47e-4,
    perDeviceThreshold: 0.08,
    rolling28dMetric: "userPerceivedAnrRate28dUserWeighted",
    description: "Share of active users who saw the app become unresponsive while using it."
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
    description: "Share of active users who experienced at least one ANR."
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
    description: "Share of active users who saw the app take too long to become interactive."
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
    description: "Share of active users who saw frames render below 30 fps."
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
    description: "Share of active users who saw excessive wakeups while the app was not active."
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
    description: "Share of active users whose device held a wakelock while the app ran in the background."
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
    description: "Share of active users whose app was killed by the low-memory killer while in use."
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
    description: "Number of crash and ANR error reports received."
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
    description: "Active users counted by Android vitals for the aggregation period."
  },
  gcsKpi({
    id: "daily_device_installs",
    label: "Daily device installs",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Devices that installed the app for the first time on each day."
  }),
  gcsKpi({
    id: "daily_device_uninstalls",
    label: "Daily device uninstalls",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "lower",
    dimensions: installDimensions,
    description: "Devices that removed the app on each day."
  }),
  gcsKpi({
    id: "daily_user_installs",
    label: "Daily user installs",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Users who installed the app for the first time on each day."
  }),
  gcsKpi({
    id: "daily_user_uninstalls",
    label: "Daily user uninstalls",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "lower",
    dimensions: installDimensions,
    description: "Users who uninstalled the app on each day."
  }),
  gcsKpi({
    id: "daily_device_upgrades",
    label: "Daily device upgrades",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Devices that upgraded the app to a new version on each day."
  }),
  gcsKpi({
    id: "active_device_installs",
    label: "Active device installs",
    source: statsSource,
    unit: "count",
    aggregation: "level",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Installs on active devices: devices with the app installed that were active on each day."
  }),
  gcsKpi({
    id: "current_device_installs",
    label: "Current device installs",
    source: statsSource,
    unit: "count",
    aggregation: "level",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Devices with the app currently installed, as of each day."
  }),
  gcsKpi({
    id: "current_user_installs",
    label: "Current user installs",
    source: statsSource,
    unit: "count",
    aggregation: "level",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Users with the app currently installed, as of each day."
  }),
  gcsKpi({
    id: "total_user_installs",
    label: "Total user installs",
    source: statsSource,
    unit: "count",
    aggregation: "level",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Total installs by users, including repeat installs."
  }),
  gcsKpi({
    id: "install_events",
    label: "Install events",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: installDimensions,
    description: "Legacy column, present only in older exports."
  }),
  gcsKpi({
    id: "uninstall_events",
    label: "Uninstall events",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "lower",
    dimensions: installDimensions,
    description: "Legacy column, present only in older exports."
  }),
  gcsKpi({
    id: "daily_crashes",
    label: "Daily crashes",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "lower",
    dimensions: ["app_version"],
    description: "Raw daily crash count from the Play Console crashes report, unlike the Android vitals crash rate."
  }),
  gcsKpi({
    id: "daily_anrs",
    label: "Daily ANRs",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "lower",
    dimensions: ["app_version"],
    description: "Raw daily ANR count from the Play Console crashes report, unlike the Android vitals ANR rate."
  }),
  gcsKpi({
    id: "daily_average_rating",
    label: "Daily average rating",
    source: statsSource,
    unit: "stars",
    aggregation: "rate",
    betterWhen: "higher",
    dimensions: ratingDimensions,
    description: "Average star rating users gave the app on each day."
  }),
  gcsKpi({
    id: "total_average_rating",
    label: "Total average rating",
    source: statsSource,
    unit: "stars",
    aggregation: "level",
    betterWhen: "higher",
    dimensions: ratingDimensions,
    description: "Cumulative average star rating for the app."
  }),
  gcsKpi({
    id: "store_listing_visitors",
    label: "Store listing visitors",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: listingDimensions,
    description: "People who visited the Play Store listing."
  }),
  gcsKpi({
    id: "store_listing_acquisitions",
    label: "Store listing acquisitions",
    source: statsSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: listingDimensions,
    description: "People who acquired the app after visiting the store listing."
  }),
  gcsKpi({
    id: "store_listing_conversion_rate",
    label: "Store listing conversion rate",
    source: statsSource,
    unit: "ratio",
    aggregation: "rate",
    betterWhen: "higher",
    dimensions: listingDimensions,
    description: "Share of store listing visitors who acquired the app."
  }),
  gcsKpi({
    id: "new_subscriptions",
    label: "New subscriptions",
    source: financeSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: ["country"],
    description: "Subscriptions started on each day, summed across products."
  }),
  gcsKpi({
    id: "canceled_subscriptions",
    label: "Canceled subscriptions",
    source: financeSource,
    unit: "count",
    aggregation: "sum",
    betterWhen: "lower",
    dimensions: ["country"],
    description: "Subscriptions canceled on each day, summed across products."
  }),
  gcsKpi({
    id: "active_subscriptions",
    label: "Active subscriptions",
    source: financeSource,
    unit: "count",
    aggregation: "level",
    betterWhen: "higher",
    dimensions: ["country"],
    description: "Active subscriptions on each day, summed across products."
  }),
  gcsKpi({
    id: "revenue_net",
    label: "Net revenue",
    source: financeSource,
    unit: "currency",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: revenueDimensions,
    description: "Net revenue after fees, taxes and refunds."
  }),
  gcsKpi({
    id: "revenue_gross",
    label: "Gross revenue",
    source: financeSource,
    unit: "currency",
    aggregation: "sum",
    betterWhen: "higher",
    dimensions: revenueDimensions,
    description: "Gross revenue from charges before fees, taxes and refunds."
  })
];
function getKpi(id) {
  const def = KPI_CATALOG.find((kpi) => kpi.id === id);
  if (def === void 0) {
    const ids = KPI_CATALOG.map((kpi) => kpi.id).join(", ");
    throw new Error(`Unknown KPI "${id}". Valid ids: ${ids}.`);
  }
  return def;
}

// src/format.ts
function formatValue(unit, value, currency) {
  if (!Number.isFinite(value)) {
    return "\u2014";
  }
  switch (unit) {
    case "ratio":
      return `${(value * 100).toFixed(2)}%`;
    case "count":
      return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(value));
    case "bytes":
      return `${(value / 1e6).toFixed(1)} MB`;
    case "stars":
      return `${value.toFixed(2)} \u2605`;
    case "currency": {
      const formatted2 = new Intl.NumberFormat("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }).format(value);
      return currency === void 0 || currency === null || currency === "" ? formatted2 : `${formatted2} ${currency}`;
    }
  }
}

// src/kpi.ts
function overallPoints(points) {
  return points.filter((point) => Object.keys(point.dims).length === 0);
}
function mean(values) {
  if (values.length === 0) {
    return null;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
function average(points, unit) {
  if (points.length === 0) {
    return null;
  }
  const weighted = unit === "ratio" && points.every((point) => point.users !== void 0);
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
function total(points, unit) {
  if (unit !== "count" && unit !== "currency") {
    return null;
  }
  if (points.length === 0) {
    return null;
  }
  return points.reduce((sum, point) => sum + point.value, 0);
}
function latestPoint(points) {
  let latest = null;
  for (const point of points) {
    if (latest === null || point.date > latest.date) {
      latest = point;
    }
  }
  return latest;
}
function summarize(def, current, previous, options) {
  const currentOverall = overallPoints(current);
  const previousOverall = overallPoints(previous);
  const currentAverage = average(currentOverall, def.unit);
  const previousAverage = average(previousOverall, def.unit);
  const latest = latestPoint(currentOverall);
  const latestValue = latest?.value ?? null;
  const previousLatest = latestPoint(previousOverall)?.value ?? null;
  const rolling28d = latest?.rolling28d ?? null;
  let delta;
  let deltaPct;
  if (def.aggregation === "level") {
    delta = latestValue === null || previousLatest === null ? null : latestValue - previousLatest;
    deltaPct = delta === null || previousLatest === null || previousLatest === 0 ? null : delta / previousLatest * 100;
  } else {
    delta = currentAverage === null || previousAverage === null ? null : currentAverage - previousAverage;
    deltaPct = delta === null || previousAverage === null || previousAverage === 0 ? null : delta / previousAverage * 100;
  }
  let trend = "unknown";
  if (delta !== null && deltaPct !== null) {
    if (Math.abs(deltaPct) < 2) {
      trend = "flat";
    } else if (def.betterWhen === "lower") {
      trend = delta < 0 ? "better" : "worse";
    } else {
      trend = delta > 0 ? "better" : "worse";
    }
  }
  const threshold = options?.perDevice === true ? def.perDeviceThreshold ?? def.badBehaviorThreshold ?? null : def.badBehaviorThreshold ?? null;
  let status;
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
    trend
  };
}

// src/mcp.ts
import { createInterface } from "node:readline";
var { z: z2 } = await import("./chunks/zod-RUUHAHRB.js");
var SUPPORTED_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
function isRecord3(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function idOf(message) {
  if (isRecord3(message) && (typeof message.id === "string" || typeof message.id === "number")) {
    return message.id;
  }
  return null;
}
function errorResponse(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}
function thrownResult(error) {
  const text = error instanceof Error ? error.message : String(error);
  return { isError: true, content: [{ type: "text", text }] };
}
function invalidArgumentsResult(error) {
  const issues = error.issues.map((issue) => {
    const path3 = issue.path.length > 0 ? `${issue.path.map(String).join(".")}: ` : "";
    return `${path3}${issue.message}`;
  });
  return {
    isError: true,
    content: [{ type: "text", text: ["Invalid arguments.", ...issues].join("\n") }]
  };
}
function protocolVersionFor(params) {
  const requested = isRecord3(params) && typeof params.protocolVersion === "string" ? params.protocolVersion : null;
  return SUPPORTED_PROTOCOL_VERSIONS.find((version) => version === requested) ?? "2025-06-18";
}
var ToolServer = class {
  info;
  tools = /* @__PURE__ */ new Map();
  constructor(info) {
    this.info = info;
  }
  registerTool(name, definition, handler) {
    this.tools.set(name, {
      name,
      title: definition.title,
      description: definition.description,
      inputSchema: definition.inputSchema,
      annotations: definition.annotations,
      handler
    });
  }
  async handle(message) {
    try {
      return await this.dispatch(message);
    } catch {
      return errorResponse(idOf(message), -32603, "Internal error");
    }
  }
  connectStdio(stdin, stdout) {
    const lines = createInterface({ input: stdin, crlfDelay: Infinity });
    lines.on("line", (line) => {
      if (line.trim() === "") {
        return;
      }
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        stdout.write(
          `${JSON.stringify(errorResponse(null, -32700, "Parse error"))}
`
        );
        return;
      }
      void this.handle(message).then((response) => {
        if (response !== null) {
          stdout.write(`${JSON.stringify(response)}
`);
        }
      });
    });
  }
  async dispatch(message) {
    if (!isRecord3(message)) {
      return errorResponse(idOf(message), -32600, "Invalid Request");
    }
    const method = message.method;
    if (typeof method !== "string") {
      return errorResponse(idOf(message), -32600, "Invalid Request");
    }
    if (message.id === void 0) {
      return null;
    }
    const id = idOf(message);
    switch (method) {
      case "initialize":
        return { jsonrpc: "2.0", id, result: this.initializeResult(message.params) };
      case "ping":
        return { jsonrpc: "2.0", id, result: {} };
      case "tools/list":
        return { jsonrpc: "2.0", id, result: { tools: this.listTools() } };
      case "tools/call":
        return this.callTool(id, message.params);
      default:
        return errorResponse(id, -32601, `Method not found: ${method}`);
    }
  }
  initializeResult(params) {
    return {
      protocolVersion: protocolVersionFor(params),
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: this.info.name, version: this.info.version }
    };
  }
  listTools() {
    return [...this.tools.values()].map((tool) => {
      const entry = {
        name: tool.name,
        description: tool.description,
        inputSchema: z2.toJSONSchema(tool.inputSchema, { target: "draft-7" }),
        annotations: tool.annotations
      };
      if (tool.title !== void 0) {
        entry.title = tool.title;
      }
      return entry;
    });
  }
  async callTool(id, params) {
    if (!isRecord3(params) || typeof params.name !== "string") {
      return errorResponse(id, -32602, "Invalid params: tools/call requires a tool name.");
    }
    const tool = this.tools.get(params.name);
    if (tool === void 0) {
      return errorResponse(id, -32602, `Unknown tool: ${params.name}`);
    }
    const args = isRecord3(params.arguments) ? params.arguments : {};
    const parsed = tool.inputSchema.safeParse(args);
    if (!parsed.success) {
      return { jsonrpc: "2.0", id, result: invalidArgumentsResult(parsed.error) };
    }
    try {
      const result = await tool.handler(parsed.data);
      return { jsonrpc: "2.0", id, result };
    } catch (error) {
      return { jsonrpc: "2.0", id, result: thrownResult(error) };
    }
  }
};

// src/publisher.ts
var BASE_URL = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";
function appUrl(app) {
  return `${BASE_URL}/${encodeURIComponent(app)}`;
}
function timestampIso(timestamp) {
  if (timestamp === void 0 || timestamp.seconds === void 0) {
    return "";
  }
  const seconds = Number(timestamp.seconds);
  if (!Number.isFinite(seconds)) {
    return "";
  }
  const nanos = timestamp.nanos ?? 0;
  return new Date(seconds * 1e3 + Math.floor(nanos / 1e6)).toISOString();
}
function mapReview(raw) {
  const comments = raw.comments ?? [];
  const user = comments.find((comment) => comment.userComment !== void 0)?.userComment;
  let developer;
  for (let index = comments.length - 1; index >= 0; index -= 1) {
    const comment = comments[index];
    if (comment?.developerComment !== void 0) {
      developer = comment.developerComment;
      break;
    }
  }
  return {
    id: raw.reviewId ?? "",
    author: raw.authorName ?? "",
    stars: user?.starRating ?? 0,
    text: user?.text ?? "",
    language: user?.reviewerLanguage ?? "",
    versionCode: user?.appVersionCode ?? null,
    versionName: user?.appVersionName ?? "",
    device: user?.device ?? "",
    androidSdk: user?.androidOsVersion ?? 0,
    lastModified: timestampIso(user?.lastModified),
    thumbsUp: user?.thumbsUpCount ?? 0,
    reply: developer === void 0 ? null : { text: developer.text ?? "", lastModified: timestampIso(developer.lastModified) }
  };
}
async function listReviews(client, app, options = {}) {
  const maxPages = options.maxPages ?? 10;
  const reviews = [];
  let token;
  for (let page = 0; page < maxPages; page += 1) {
    const response = await client.request({
      method: "GET",
      url: `${appUrl(app)}/reviews`,
      query: {
        maxResults: 100,
        translationLanguage: options.translationLanguage,
        token
      }
    });
    for (const review of response.reviews ?? []) {
      reviews.push(mapReview(review));
    }
    token = response.tokenPagination?.nextPageToken;
    if (token === void 0 || token === "") {
      break;
    }
  }
  return reviews;
}
async function replyToReview(client, app, reviewId, text) {
  if (text.length > 350) {
    throw new Error(`Reply text is ${text.length} characters; Google allows at most 350.`);
  }
  const response = await client.request({
    method: "POST",
    url: `${appUrl(app)}/reviews/${encodeURIComponent(reviewId)}:reply`,
    body: { replyText: text }
  });
  const lastModified = timestampIso(response.result?.lastEdited);
  return {
    reviewId,
    text: response.result?.replyText ?? text,
    lastModified: lastModified === "" ? null : lastModified
  };
}
async function withEdit(client, app, fn, options) {
  const base = appUrl(app);
  const edit = await client.request({
    method: "POST",
    url: `${base}/edits`,
    body: {}
  });
  const editId = edit.id;
  if (editId === void 0 || editId === "") {
    throw new Error("Google Play returned no edit id.");
  }
  const editUrl = `${base}/edits/${encodeURIComponent(editId)}`;
  try {
    const result = await fn(editId);
    if (options.commit) {
      await client.request({ method: "POST", url: `${editUrl}:commit` });
    } else {
      await client.request({ method: "DELETE", url: editUrl });
    }
    return result;
  } catch (error) {
    try {
      await client.request({ method: "DELETE", url: editUrl });
    } catch {
    }
    throw error;
  }
}
function mapRelease(raw) {
  return {
    name: raw.name ?? "",
    status: raw.status ?? "",
    versionCodes: raw.versionCodes ?? [],
    userFraction: raw.userFraction ?? null,
    releaseNotes: (raw.releaseNotes ?? []).map((note) => ({
      language: note.language ?? "",
      text: note.text ?? ""
    }))
  };
}
function mapTrack(raw) {
  return {
    track: raw.track ?? "",
    releases: (raw.releases ?? []).map(mapRelease)
  };
}
async function getTracks(client, app) {
  return withEdit(
    client,
    app,
    async (editId) => {
      const response = await client.request({
        method: "GET",
        url: `${appUrl(app)}/edits/${encodeURIComponent(editId)}/tracks`
      });
      return (response.tracks ?? []).map(mapTrack);
    },
    { commit: false }
  );
}
function rolloutState(release) {
  return {
    status: release.status ?? "",
    userFraction: release.userFraction ?? null,
    versionCodes: release.versionCodes ?? []
  };
}
async function updateRollout(client, app, options) {
  const trackName = options.track ?? "production";
  return withEdit(
    client,
    app,
    async (editId) => {
      const url = `${appUrl(app)}/edits/${encodeURIComponent(editId)}/tracks/${encodeURIComponent(trackName)}`;
      const track = await client.request({ method: "GET", url });
      const releases = track.releases ?? [];
      const current = releases.find(
        (release) => release.status === "inProgress" || release.status === "halted"
      );
      if (current === void 0) {
        throw new Error(`No in-progress or halted release on track "${trackName}".`);
      }
      const next = { ...current };
      switch (options.action) {
        case "set_fraction": {
          const fraction = options.fraction;
          if (fraction === void 0) {
            throw new Error("set_fraction requires a fraction.");
          }
          if (!(fraction > 0 && fraction < 1)) {
            throw new Error(`fraction must be greater than 0 and less than 1, got ${fraction}.`);
          }
          const currentFraction = current.userFraction ?? 0;
          if (fraction <= currentFraction) {
            throw new Error(
              `fraction ${fraction} must be greater than the current fraction ${currentFraction}.`
            );
          }
          next.status = "inProgress";
          next.userFraction = fraction;
          break;
        }
        case "halt":
          if (current.status !== "inProgress") {
            throw new Error(`Cannot halt a release with status "${current.status}".`);
          }
          next.status = "halted";
          break;
        case "resume":
          if (current.status !== "halted") {
            throw new Error(`Cannot resume a release with status "${current.status}".`);
          }
          next.status = "inProgress";
          break;
        case "complete":
          next.status = "completed";
          delete next.userFraction;
          break;
      }
      const nextReleases = releases.map(
        (release) => release === current ? next : release
      );
      await client.request({
        method: "PUT",
        url,
        body: { ...track, releases: nextReleases }
      });
      return { before: rolloutState(current), after: rolloutState(next) };
    },
    { commit: true }
  );
}

// src/reporting.ts
var BASE_URL2 = "https://playdeveloperreporting.googleapis.com/v1beta1";
var DAILY_TIME_ZONE = "America/Los_Angeles";
var HOURLY_TIME_ZONE = "UTC";
async function searchApps(client) {
  const apps = [];
  let pageToken;
  do {
    const response = await client.request({
      method: "GET",
      url: `${BASE_URL2}/apps:search`,
      query: pageToken === void 0 ? void 0 : { pageToken }
    });
    for (const app of response.apps ?? []) {
      if (app.packageName !== void 0 && app.packageName !== "") {
        apps.push({
          packageName: app.packageName,
          displayName: app.displayName !== void 0 && app.displayName !== "" ? app.displayName : app.packageName
        });
      }
    }
    pageToken = response.nextPageToken;
  } while (pageToken !== void 0 && pageToken !== "");
  return apps;
}
var PERCENT_CONVERTED_NOTE = "Google returned percentages; converted.";
function pad2(value) {
  return String(value).padStart(2, "0");
}
function parseDate(date) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (match === null) {
    throw new Error(`Invalid date "${date}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1] ?? "0");
  const month = Number(match[2] ?? "0");
  const day = Number(match[3] ?? "0");
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new Error(`Invalid date "${date}". Expected a real calendar date.`);
  }
  return { year, month, day };
}
function formatDate(year, month, day) {
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}
function shiftDate(date, days) {
  const parts = parseDate(date);
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return formatDate(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}
function daysBetween(from, to) {
  const start = parseDate(from);
  const end = parseDate(to);
  const startTime = Date.UTC(start.year, start.month - 1, start.day);
  const endTime = Date.UTC(end.year, end.month - 1, end.day);
  return Math.round((endTime - startTime) / 864e5);
}
function toDateString(date) {
  return formatDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}
function googleDateString(value) {
  if (value === void 0) {
    return null;
  }
  if (value.year === void 0 || value.month === void 0 || value.day === void 0) {
    return null;
  }
  return formatDate(value.year, value.month, value.day);
}
function pointDate(startTime, granularity) {
  if (granularity === "hourly") {
    const date = googleDateString(startTime);
    if (date === null) {
      return null;
    }
    return `${date}T${pad2(startTime.hours ?? 0)}:00Z`;
  }
  return googleDateString(startTime);
}
function dateTimeAt(date, timeZone, hours) {
  const parts = parseDate(date);
  const value = {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    timeZone: { id: timeZone }
  };
  if (hours !== null) {
    value.hours = hours;
  }
  return value;
}
function buildTimeline(from, to, granularity) {
  const endDate = shiftDate(to, 1);
  if (granularity === "hourly") {
    return {
      aggregationPeriod: "HOURLY",
      startTime: dateTimeAt(from, HOURLY_TIME_ZONE, 0),
      endTime: dateTimeAt(endDate, HOURLY_TIME_ZONE, 0)
    };
  }
  return {
    aggregationPeriod: "DAILY",
    startTime: dateTimeAt(from, DAILY_TIME_ZONE, null),
    endTime: dateTimeAt(endDate, DAILY_TIME_ZONE, null)
  };
}
function renderFilter(filter) {
  if (filter === void 0) {
    return void 0;
  }
  const clauses = Object.entries(filter).filter(([key]) => key !== "").map(([key, value]) => {
    if (key === "versionCode" || key === "apiLevel") {
      return `${key} = ${value}`;
    }
    const escaped = value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
    return `${key} = "${escaped}"`;
  });
  return clauses.length === 0 ? void 0 : clauses.join(" AND ");
}
function metricValue(row, metric) {
  const found = (row.metrics ?? []).find((entry) => entry.metric === metric);
  const value = found?.decimalValue?.value;
  if (value === void 0) {
    return null;
  }
  return value === "" ? "0" : value;
}
function dimensionMap(row) {
  const dims = {};
  for (const dimension of row.dimensions ?? []) {
    if (dimension.dimension === void 0) {
      continue;
    }
    const value = dimension.stringValue ?? dimension.int64Value;
    if (value !== void 0) {
      dims[dimension.dimension] = value;
    }
  }
  return dims;
}
function ratioMetricNames(kpis) {
  const names = /* @__PURE__ */ new Set();
  for (const kpi of kpis) {
    if (kpi.unit !== "ratio") {
      continue;
    }
    names.add(kpi.apiMetric);
    if (kpi.rolling28dMetric !== void 0) {
      names.add(kpi.rolling28dMetric);
    }
  }
  return names;
}
function responseUsesPercent(rows, ratioMetrics) {
  for (const row of rows) {
    for (const metric of row.metrics ?? []) {
      if (metric.metric === void 0 || !ratioMetrics.has(metric.metric)) {
        continue;
      }
      const value = metric.decimalValue?.value;
      if (value === void 0 || value === "") {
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
function mapRows(rows, kpis, app, granularity, percent) {
  const scale = percent ? 0.01 : 1;
  const points = [];
  for (const row of rows) {
    if (row.startTime === void 0) {
      continue;
    }
    const date = pointDate(row.startTime, granularity);
    if (date === null) {
      continue;
    }
    const dims = dimensionMap(row);
    const userValue = metricValue(row, "distinctUsers");
    const users = userValue === null ? void 0 : Number(userValue);
    for (const kpi of kpis) {
      const rawValue = metricValue(row, kpi.apiMetric);
      if (rawValue === null) {
        continue;
      }
      const value = Number(rawValue) * (kpi.unit === "ratio" ? scale : 1);
      if (!Number.isFinite(value)) {
        continue;
      }
      const point = { kpi: kpi.id, app, date, value, dims: { ...dims } };
      if (users !== void 0 && Number.isFinite(users)) {
        point.users = users;
      }
      if (kpi.rolling28dMetric !== void 0) {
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
async function queryKpis(client, options) {
  const groups = /* @__PURE__ */ new Map();
  for (const kpi of options.kpis) {
    const group = groups.get(kpi.metricSet);
    if (group === void 0) {
      groups.set(kpi.metricSet, [kpi]);
    } else {
      group.push(kpi);
    }
  }
  const filter = renderFilter(options.filter);
  const points = [];
  for (const [metricSet, group] of groups) {
    const metricNames = [];
    for (const kpi of group) {
      metricNames.push(kpi.apiMetric);
      if (kpi.rolling28dMetric !== void 0) {
        metricNames.push(kpi.rolling28dMetric);
      }
    }
    metricNames.push("distinctUsers");
    const ratioMetrics = ratioMetricNames(group);
    let pageToken;
    do {
      const body = {
        metrics: Array.from(new Set(metricNames)),
        dimensions: options.breakdown === void 0 ? [] : [options.breakdown],
        timelineSpec: buildTimeline(options.from, options.to, options.granularity),
        userCohort: options.cohort ?? "OS_PUBLIC",
        pageSize: 1e4
      };
      if (filter !== void 0) {
        body.filter = filter;
      }
      if (pageToken !== void 0) {
        body.pageToken = pageToken;
      }
      const response = await client.request({
        method: "POST",
        url: `${BASE_URL2}/apps/${encodeURIComponent(options.app)}/${metricSet}:query`,
        body
      });
      const rows = response.rows ?? [];
      const percent = responseUsesPercent(rows, ratioMetrics);
      if (percent && options.notes !== void 0 && !options.notes.includes(PERCENT_CONVERTED_NOTE)) {
        options.notes.push(PERCENT_CONVERTED_NOTE);
      }
      points.push(...mapRows(rows, group, options.app, options.granularity, percent));
      pageToken = response.nextPageToken;
    } while (pageToken !== void 0 && pageToken !== "");
  }
  return points;
}
async function getFreshness(client, app, metricSet) {
  const response = await client.request({
    method: "GET",
    url: `${BASE_URL2}/apps/${encodeURIComponent(app)}/${metricSet}`
  });
  const freshness = {};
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
function latestDataDate(freshness, granularity) {
  if (granularity === "hourly") {
    return freshness.HOURLY ?? null;
  }
  const end = freshness.DAILY;
  return end === void 0 ? null : shiftDate(end, -1);
}
function decimalNumber(value) {
  if (value === void 0 || value === "") {
    return 0;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
async function listAnomalies(client, app, options) {
  const anomalies = [];
  let pageToken;
  do {
    const query = {
      pageSize: options.pageSize ?? 100
    };
    if (options.from !== void 0) {
      query.filter = `activeBetween("${options.from}T00:00:00Z", UNBOUNDED)`;
    }
    if (pageToken !== void 0) {
      query.pageToken = pageToken;
    }
    const response = await client.request({
      method: "GET",
      url: `${BASE_URL2}/apps/${encodeURIComponent(app)}/anomalies`,
      query
    });
    for (const anomaly of response.anomalies ?? []) {
      const dims = {};
      for (const dimension of anomaly.dimensions ?? []) {
        if (dimension.dimension === void 0) {
          continue;
        }
        const value = dimension.stringValue ?? dimension.int64Value;
        if (value !== void 0) {
          dims[dimension.dimension] = value;
        }
      }
      anomalies.push({
        metricSet: anomaly.metricSet ?? "",
        metric: anomaly.metric?.metric ?? "",
        value: decimalNumber(anomaly.metric?.decimalValue?.value),
        dims,
        start: googleDateString(anomaly.timelineSpec?.startTime) ?? "",
        end: googleDateString(anomaly.timelineSpec?.endTime) ?? ""
      });
    }
    pageToken = response.nextPageToken;
  } while (pageToken !== void 0 && pageToken !== "");
  return anomalies;
}
function normalizeIssueType(type) {
  if (type === "APPLICATION_NOT_RESPONDING") {
    return "ANR";
  }
  if (type === "CRASH" || type === "NON_FATAL") {
    return type;
  }
  return "UNKNOWN";
}
async function searchIssues(client, app, options) {
  const start = parseDate(options.from);
  const end = parseDate(shiftDate(options.to, 1));
  const orderBy = options.orderBy === "reports" ? "errorReportCount desc" : "distinctUsers desc";
  const query = {
    "interval.startTime.year": start.year,
    "interval.startTime.month": start.month,
    "interval.startTime.day": start.day,
    "interval.startTime.timeZone.id": DAILY_TIME_ZONE,
    "interval.endTime.year": end.year,
    "interval.endTime.month": end.month,
    "interval.endTime.day": end.day,
    "interval.endTime.timeZone.id": DAILY_TIME_ZONE,
    orderBy,
    pageSize: options.limit
  };
  if (options.type !== void 0) {
    query.filter = `errorIssueType = ${options.type}`;
  }
  const response = await client.request({
    method: "GET",
    url: `${BASE_URL2}/apps/${encodeURIComponent(app)}/errorIssues:search`,
    query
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
    uri: issue.issueUri ?? null
  }));
}

// src/server.ts
var { z: z3 } = await import("./chunks/zod-RUUHAHRB.js");
var DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
function textResult(text, structuredContent) {
  if (structuredContent === void 0) {
    return { content: [{ type: "text", text }] };
  }
  return { content: [{ type: "text", text }], structuredContent };
}
function errorResult(text) {
  return { isError: true, content: [{ type: "text", text }] };
}
async function guard(fn) {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof PlayApiError) {
      return errorResult(`${error.message}
Hint: ${error.hint}`);
    }
    return errorResult(error instanceof Error ? error.message : String(error));
  }
}
function resolveApp(app, defaultPackage) {
  if (app !== void 0 && app !== "") {
    return app;
  }
  return defaultPackage;
}
function cell(value) {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}
function formatted(unit, value, currency) {
  return value === null ? "\u2014" : formatValue(unit, value, currency);
}
function seriesCurrency(series) {
  for (const point of series) {
    if (point.currency !== void 0 && point.currency !== "") {
      return point.currency;
    }
  }
  return null;
}
function showTotal(unit) {
  return unit === "count" || unit === "currency";
}
function missingReportMessage(def, app, from, to, bucket) {
  const lines = [
    `No stored data for ${def.id} for ${app} between ${from} and ${to}. Run reports_sync to download the Play Console monthly reports.`
  ];
  if (bucket === null) {
    lines.push("Set the Reports bucket in the plugin settings (CLAUDE_PLUGIN_OPTION_REPORTS_BUCKET) first.");
  }
  return lines.join(" ");
}
function formattedDelta(deltaPct) {
  if (deltaPct === null) {
    return "\u2014";
  }
  const sign = deltaPct > 0 ? "+" : "";
  return `${sign}${deltaPct.toFixed(1)}%`;
}
function dimensionsLabel(dims) {
  const entries = Object.entries(dims);
  if (entries.length === 0) {
    return "\u2014";
  }
  return entries.map(([key, value]) => `${key}=${value}`).join(", ");
}
function inRange(points, from, to) {
  return points.filter((point) => {
    const day = point.date.slice(0, 10);
    return day >= from && day <= to;
  });
}
function kpiRanges(defs, cutoffs, requestedFrom, requestedTo, today) {
  const ranges = /* @__PURE__ */ new Map();
  for (const def of defs) {
    const cutoff = cutoffs.get(def.id) ?? null;
    const to = requestedTo === void 0 ? cutoff ?? today : cutoff !== null && requestedTo > cutoff ? cutoff : requestedTo;
    const from = requestedFrom ?? shiftDate(to, -27);
    ranges.set(def.id, {
      from,
      to,
      clampedTo: requestedTo !== void 0 && to !== requestedTo ? to : null
    });
  }
  return ranges;
}
function requestedRange(requestedFrom, requestedTo, ranges, today) {
  if (requestedTo !== void 0) {
    return { from: requestedFrom ?? shiftDate(requestedTo, -27), to: requestedTo };
  }
  let from = null;
  let to = null;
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
function summarizeBreakdown(def, dimension, current, previous) {
  const slices = /* @__PURE__ */ new Map();
  const sliceFor = (value) => {
    const existing = slices.get(value);
    if (existing !== void 0) {
      return existing;
    }
    const created = { current: [], previous: [], users: 0 };
    slices.set(value, created);
    return created;
  };
  for (const point of current) {
    const value = point.dims[dimension];
    if (value === void 0) {
      continue;
    }
    const slice = sliceFor(value);
    slice.current.push({ ...point, dims: {} });
    slice.users += point.users ?? 0;
  }
  for (const point of previous) {
    const value = point.dims[dimension];
    if (value === void 0) {
      continue;
    }
    sliceFor(value).previous.push({ ...point, dims: {} });
  }
  return [...slices.entries()].sort((left, right) => {
    const byUsers = right[1].users - left[1].users;
    return byUsers !== 0 ? byUsers : left[0].localeCompare(right[0]);
  }).slice(0, 10).map(([value, slice]) => ({
    value,
    summary: summarize(def, slice.current, slice.previous, {
      perDevice: dimension === "deviceModel"
    })
  }));
}
function renderKpiQueryText(app, requestedFrom, requestedTo, granularity, breakdown, freshness, notes, results) {
  const lines = [
    `# Play KPIs for ${app}`,
    "",
    `${requestedFrom} to ${requestedTo} (${granularity})`
  ];
  const freshnessParts = Object.entries(freshness).map(
    ([metricSet, date]) => `${metricSet}: ${date ?? "unknown"}`
  );
  if (freshnessParts.length > 0) {
    lines.push(`Freshness (latest end date): ${freshnessParts.join(", ")}`);
  }
  const withTotal = results.some((result) => showTotal(result.def.unit));
  const withRolling = results.some((result) => result.def.rolling28dMetric !== void 0);
  const header = ["KPI", "Latest"];
  if (withRolling) {
    header.push("28-day (Google)");
  }
  header.push("Average");
  if (withTotal) {
    header.push("Total");
  }
  header.push("Previous", "\u0394", "Trend", "Status", "Threshold");
  const align = header.map(
    (name) => name === "KPI" || name === "Trend" || name === "Status" ? "---" : "---:"
  );
  lines.push("", `| ${header.join(" | ")} |`, `| ${align.join(" | ")} |`);
  for (const result of results) {
    const { def, summary } = result;
    const currency = seriesCurrency(result.series);
    const cells = [
      cell(def.label),
      formatted(def.unit, summary.latest, currency)
    ];
    if (withRolling) {
      cells.push(formatted(def.unit, summary.rolling28d, currency));
    }
    cells.push(formatted(def.unit, summary.average, currency));
    if (withTotal) {
      cells.push(formatted(def.unit, summary.total, currency));
    }
    cells.push(
      formatted(def.unit, summary.previousAverage, currency),
      formattedDelta(summary.deltaPct),
      summary.trend,
      summary.status,
      formatted(def.unit, summary.threshold, currency)
    );
    lines.push(`| ${cells.join(" | ")} |`);
  }
  if (notes.length > 0) {
    lines.push("", ...notes);
  }
  for (const result of results) {
    const { def, series } = result;
    const currency = seriesCurrency(series);
    lines.push("", `## ${def.label} (${def.id})`, "");
    if (result.clampedTo !== null) {
      lines.push(`Clamped to ${result.clampedTo} by data freshness.`, "");
    }
    if (breakdown !== void 0 && result.breakdown !== void 0) {
      lines.push(
        `| ${breakdown} | Average | \u0394 | Status |`,
        "| --- | ---: | ---: | --- |"
      );
      for (const entry of result.breakdown) {
        lines.push(
          `| ${cell(entry.value)} | ${formatted(
            def.unit,
            entry.summary.average,
            currency
          )} | ${formattedDelta(entry.summary.deltaPct)} | ${entry.summary.status} |`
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
          point.users ?? null
        )} | ${cell(dimensionsLabel(point.dims))} |`
      );
    }
  }
  return lines.join("\n");
}
function rolloutPercent(status, userFraction) {
  if (status === "completed") {
    return "100%";
  }
  if (userFraction === null) {
    return "\u2014";
  }
  return `${Number((userFraction * 100).toFixed(2))}%`;
}
function starLabel(stars) {
  const filled = Math.max(0, Math.min(5, Math.round(stars)));
  return `${"\u2605".repeat(filled)}${"\u2606".repeat(5 - filled)} ${stars}/5`;
}
function isoDay(value) {
  return value === "" ? "\u2014" : value.slice(0, 10);
}
function renderReviewsList(app, reviews) {
  const lines = [
    `# Reviews for ${app}`,
    "",
    "Google Play returns reviews only from about the last 7 days, plus older reviews edited recently."
  ];
  if (reviews.length === 0) {
    lines.push("", "No reviews matched.");
    return lines.join("\n");
  }
  for (const review of reviews) {
    const version = review.versionCode === null ? "v\u2014" : `v${review.versionCode}`;
    const versionName = review.versionName === "" ? "" : ` (${review.versionName})`;
    const language = review.language === "" ? "\u2014" : review.language;
    lines.push(
      "",
      `## ${starLabel(review.stars)} \xB7 ${isoDay(review.lastModified)} \xB7 ${version}${versionName} \xB7 ${language}`,
      "",
      review.text === "" ? "_(no text)_" : review.text.slice(0, 500)
    );
    if (review.reply !== null) {
      lines.push("", `> Reply (${isoDay(review.reply.lastModified)}): ${review.reply.text}`);
    }
  }
  return lines.join("\n");
}
function topVersionCounts(reviews) {
  const counts = /* @__PURE__ */ new Map();
  for (const review of reviews) {
    counts.set(review.versionCode, (counts.get(review.versionCode) ?? 0) + 1);
  }
  return [...counts.entries()].sort((left, right) => {
    const byCount = right[1] - left[1];
    if (byCount !== 0) {
      return byCount;
    }
    return (right[0] ?? 0) - (left[0] ?? 0);
  }).slice(0, 5).map(([versionCode, count]) => ({ versionCode, count }));
}
function topLanguageCounts(reviews) {
  const counts = /* @__PURE__ */ new Map();
  for (const review of reviews) {
    counts.set(review.language, (counts.get(review.language) ?? 0) + 1);
  }
  return [...counts.entries()].sort((left, right) => {
    const byCount = right[1] - left[1];
    return byCount !== 0 ? byCount : left[0].localeCompare(right[0]);
  }).slice(0, 5).map(([language, count]) => ({ language, count }));
}
function summarizeReviews(app, reviews) {
  const count = reviews.length;
  const averageStars = count === 0 ? null : reviews.reduce((sum, review) => sum + review.stars, 0) / count;
  const distribution = [1, 2, 3, 4, 5].map((stars) => ({
    stars,
    count: reviews.filter((review) => review.stars === stars).length
  }));
  const unansweredReviews = reviews.filter((review) => review.reply === null);
  const dates = reviews.map((review) => review.lastModified).filter((value) => value !== "").sort();
  return {
    app,
    count,
    averageStars,
    distribution,
    unanswered: unansweredReviews.length,
    unansweredLowStars: unansweredReviews.filter(
      (review) => review.stars >= 1 && review.stars <= 3
    ).length,
    versions: topVersionCounts(reviews),
    languages: topLanguageCounts(reviews),
    oldest: dates[0] ?? null,
    newest: dates[dates.length - 1] ?? null
  };
}
function renderReviewsSummary(summary) {
  const lines = [
    `# Reviews summary for ${summary.app}`,
    "",
    `- Reviews: ${summary.count}`,
    `- Average: ${summary.averageStars === null ? "\u2014" : formatValue("stars", summary.averageStars)}`,
    `- Unanswered: ${summary.unanswered} (${summary.unansweredLowStars} rated 1-3 stars)`,
    `- Oldest: ${isoDay(summary.oldest ?? "")} \xB7 Newest: ${isoDay(summary.newest ?? "")}`,
    "",
    "| Stars | Reviews |",
    "| ---: | ---: |"
  ];
  for (const entry of summary.distribution) {
    lines.push(`| ${entry.stars} | ${entry.count} |`);
  }
  lines.push("", "## Top versions", "", "| Version | Reviews |", "| --- | ---: |");
  if (summary.versions.length === 0) {
    lines.push("| \u2014 | 0 |");
  }
  for (const entry of summary.versions) {
    lines.push(
      `| ${entry.versionCode === null ? "unknown" : entry.versionCode} | ${entry.count} |`
    );
  }
  lines.push("", "## Top languages", "", "| Language | Reviews |", "| --- | ---: |");
  if (summary.languages.length === 0) {
    lines.push("| \u2014 | 0 |");
  }
  for (const entry of summary.languages) {
    lines.push(`| ${cell(entry.language === "" ? "unknown" : entry.language)} | ${entry.count} |`);
  }
  return lines.join("\n");
}
function renderReleaseStatus(app, tracks) {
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
      "| --- | --- | --- | ---: | ---: |"
    );
    for (const release of track.releases) {
      lines.push(
        `| ${cell(release.name === "" ? "\u2014" : release.name)} | ${cell(
          release.status === "" ? "\u2014" : release.status
        )} | ${release.versionCodes.length === 0 ? "\u2014" : release.versionCodes.join(", ")} | ${rolloutPercent(release.status, release.userFraction)} | ${release.releaseNotes.length} |`
      );
    }
  }
  return lines.join("\n");
}
function createServer({ config, client, now }) {
  const server = new ToolServer({ name: "play-console-insights", version: "0.3.0" });
  const clock = typeof now === "function" ? now : () => now ?? /* @__PURE__ */ new Date();
  server.registerTool(
    "apps_list",
    {
      title: "List Play apps",
      description: "List the Google Play apps the configured service account can access. Use it when you need a package name for another tool.",
      inputSchema: z3.object({}),
      annotations: { readOnlyHint: true, openWorldHint: true }
    },
    async () => guard(async () => {
      const apps = await searchApps(client);
      const lines = ["# Apps", "", "| Package | Name |", "| --- | --- |"];
      for (const app of apps) {
        lines.push(`| ${cell(app.packageName)} | ${cell(app.displayName)} |`);
      }
      if (apps.length === 0) {
        lines.push("", "No apps found.");
      }
      return textResult(lines.join("\n"), { apps });
    })
  );
  server.registerTool(
    "kpi_catalog",
    {
      title: "KPI catalog",
      description: "List the Android vitals and Play Console report KPIs this server can query, with units, dimensions and thresholds. Use it to find a KPI id or check which breakdowns a KPI supports.",
      inputSchema: z3.object({
        source: z3.enum(["reporting", "gcs_stats", "gcs_finance"]).optional().describe(
          "Data source to filter by: reporting for Android vitals, gcs_stats for Play Console report stats or gcs_finance for revenue. Defaults to every source."
        )
      }),
      annotations: { readOnlyHint: true, openWorldHint: true }
    },
    async (args) => guard(async () => {
      const catalog = args.source === void 0 ? [...KPI_CATALOG] : KPI_CATALOG.filter((def) => def.source === args.source);
      const entries = catalog.map((def) => ({
        id: def.id,
        label: def.label,
        source: def.source,
        unit: def.unit,
        aggregation: def.aggregation,
        granularities: def.granularities,
        dimensions: def.dimensions,
        threshold: def.badBehaviorThreshold ?? null,
        description: def.description
      }));
      const lines = [
        "# KPI catalog",
        "",
        "| ID | Label | Source | Unit | Aggregation | Granularities | Dimensions | Threshold | Description |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"
      ];
      for (const def of entries) {
        lines.push(
          `| ${def.id} | ${cell(def.label)} | ${def.source} | ${def.unit} | ${def.aggregation} | ${def.granularities.join(
            ", "
          )} | ${def.dimensions.length === 0 ? "\u2014" : def.dimensions.join(", ")} | ${def.threshold === null ? "\u2014" : String(def.threshold)} | ${cell(def.description)} |`
        );
      }
      return textResult(lines.join("\n"), { kpis: entries });
    })
  );
  server.registerTool(
    "kpi_query",
    {
      title: "Query Play KPIs",
      description: "Query Android vitals and Play Console report KPIs for an app, with period comparison, threshold status and optional breakdowns. Use it to check stability, installs, ratings or revenue over a date range.",
      inputSchema: z3.object({
        app: z3.string().optional().describe(
          "Android package name, such as com.example.app. Defaults to the plugin's default package."
        ),
        kpis: z3.array(z3.string()).min(1).max(10).describe(
          "KPI ids from kpi_catalog, such as user_perceived_crash_rate. Pass 1 to 10 ids."
        ),
        from: z3.string().regex(DATE_PATTERN).optional().describe(
          "Inclusive date, YYYY-MM-DD. Defaults to the 28 days ending at the latest available data."
        ),
        to: z3.string().regex(DATE_PATTERN).optional().describe(
          "Inclusive date, YYYY-MM-DD. Defaults to the latest available data."
        ),
        granularity: z3.enum(["daily", "hourly"]).default("daily").describe("Aggregation period, daily or hourly. Defaults to daily."),
        breakdown: z3.enum(BREAKDOWN_DIMENSIONS).optional().describe(
          "Split each KPI by this dimension; must be one the KPI supports (see kpi_catalog)."
        ),
        filter: z3.object({}).catchall(z3.string()).optional().describe(
          "Extra API filters as key-value pairs, such as versionCode 1252 or countryCode US. Omit for no filter."
        ),
        compare: z3.boolean().default(true).describe("Compare with the previous period of equal length. Defaults to true."),
        cohort: z3.enum(["OS_PUBLIC", "APP_TESTERS"]).default("OS_PUBLIC").describe("User cohort, OS_PUBLIC or APP_TESTERS. Defaults to OS_PUBLIC.")
      }),
      annotations: { readOnlyHint: true, openWorldHint: true }
    },
    async (args) => guard(async () => {
      const app = resolveApp(args.app, config.defaultPackage);
      if (app === null) {
        return errorResult(
          "No app given. Pass app or set the default package (CLAUDE_PLUGIN_OPTION_DEFAULT_PACKAGE)."
        );
      }
      const granularity = args.granularity === "hourly" ? "hourly" : "daily";
      const compare = args.compare !== false;
      const cohort = args.cohort === "APP_TESTERS" ? "APP_TESTERS" : "OS_PUBLIC";
      let defs;
      try {
        defs = args.kpis.map((id) => getKpi(id));
      } catch (error) {
        return errorResult(error instanceof Error ? error.message : String(error));
      }
      for (const def of defs) {
        if (!def.granularities.includes(granularity)) {
          return errorResult(
            `KPI "${def.id}" does not support ${granularity} granularity. Allowed: ${def.granularities.join(
              ", "
            )}.`
          );
        }
        if (args.breakdown !== void 0 && !def.dimensions.includes(args.breakdown)) {
          const supported = def.dimensions.length === 0 ? "none" : def.dimensions.join(", ");
          return errorResult(
            `KPI "${def.id}" does not support breakdown by "${args.breakdown}". Supported: ${supported}.`
          );
        }
      }
      const vitalsDefs = defs.filter((def) => def.source === "reporting");
      const reportDefs = defs.filter((def) => def.source !== "reporting");
      const freshnessOutput = {};
      const notes = [];
      const cutoffs = /* @__PURE__ */ new Map();
      const today = toDateString(clock());
      let store = null;
      try {
        if (vitalsDefs.length > 0) {
          const metricSets = Array.from(new Set(vitalsDefs.map((def) => def.metricSet)));
          const metricCutoffs = /* @__PURE__ */ new Map();
          for (const metricSet of metricSets) {
            const freshness = await getFreshness(client, app, metricSet);
            freshnessOutput[metricSet] = granularity === "daily" ? freshness.DAILY ?? null : freshness.HOURLY ?? null;
            metricCutoffs.set(metricSet, latestDataDate(freshness, granularity));
          }
          for (const def of vitalsDefs) {
            cutoffs.set(def.id, metricCutoffs.get(def.metricSet) ?? null);
          }
        }
        if (reportDefs.length > 0) {
          const { openStore } = await import("./chunks/store-I54BJOTN.js");
          store = openStore(resolveDataDir(config));
          const coverage = store.coverage(app);
          for (const def of reportDefs) {
            const latest = coverage.find((entry) => entry.kpi === def.id)?.to ?? null;
            freshnessOutput[def.id] = latest;
            cutoffs.set(def.id, latest);
          }
        }
        let ranges = /* @__PURE__ */ new Map();
        let requested = { from: today, to: today };
        try {
          ranges = kpiRanges(defs, cutoffs, args.from, args.to, today);
          requested = requestedRange(args.from, args.to, ranges, today);
          for (const range of ranges.values()) {
            parseDate(range.from);
            parseDate(range.to);
            if (range.from > range.to) {
              throw new Error(
                `from (${range.from}) must be on or before to (${range.to}).`
              );
            }
          }
          parseDate(requested.from);
          parseDate(requested.to);
        } catch (error) {
          return errorResult(error instanceof Error ? error.message : String(error));
        }
        const groupsFor = (groupDefs) => {
          const groups = /* @__PURE__ */ new Map();
          for (const def of groupDefs) {
            const range = ranges.get(def.id) ?? {
              from: requested.from,
              to: requested.to,
              clampedTo: null
            };
            const key = `${range.from}\0${range.to}`;
            const group = groups.get(key);
            if (group === void 0) {
              groups.set(key, { defs: [def], from: range.from, to: range.to });
            } else {
              group.defs.push(def);
            }
          }
          return groups;
        };
        const currentByKpi = /* @__PURE__ */ new Map();
        const previousByKpi = /* @__PURE__ */ new Map();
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
              notes
            }),
            group.from,
            group.to
          );
          for (const def of group.defs) {
            currentByKpi.set(
              def.id,
              currentPoints.filter((point) => point.kpi === def.id)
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
              notes
            }),
            previousFrom,
            previousTo
          );
          for (const def of group.defs) {
            previousByKpi.set(
              def.id,
              previousPoints.filter((point) => point.kpi === def.id)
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
              dim: args.breakdown
            });
            for (const def of group.defs) {
              currentByKpi.set(
                def.id,
                currentPoints.filter((point) => point.kpi === def.id)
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
              dim: args.breakdown
            });
            for (const def of group.defs) {
              previousByKpi.set(
                def.id,
                previousPoints.filter((point) => point.kpi === def.id)
              );
            }
          }
        }
        const results = defs.map((def) => {
          const range = ranges.get(def.id) ?? {
            from: requested.from,
            to: requested.to,
            clampedTo: null
          };
          const current = currentByKpi.get(def.id) ?? [];
          const previous = previousByKpi.get(def.id) ?? [];
          const series = [...current].sort(
            (left, right) => left.date.localeCompare(right.date)
          );
          const result = {
            def,
            from: range.from,
            to: range.to,
            clampedTo: range.clampedTo,
            summary: summarize(def, series, previous),
            series
          };
          if (args.breakdown !== void 0) {
            result.breakdown = summarizeBreakdown(def, args.breakdown, current, previous);
          }
          if (def.source !== "reporting" && store !== null) {
            const missing = args.breakdown === void 0 ? current.length === 0 : store.readPoints({
              app,
              kpis: [def.id],
              from: range.from,
              to: range.to
            }).length === 0;
            if (missing) {
              result.message = missingReportMessage(
                def,
                app,
                range.from,
                range.to,
                config.reportsBucket
              );
            }
          }
          return result;
        });
        const effectiveFrom = results.reduce(
          (earliest, result) => result.from < earliest ? result.from : earliest,
          results[0]?.from ?? requested.from
        );
        const effectiveTo = results.reduce(
          (latest, result) => result.to > latest ? result.to : latest,
          results[0]?.to ?? requested.to
        );
        const clampedValues = new Set(
          results.map((result) => result.clampedTo).filter((value) => value !== null)
        );
        const allClamped = results.every((result) => result.clampedTo !== null);
        const clampedTo = allClamped && clampedValues.size === 1 ? [...clampedValues][0] ?? null : null;
        const output = {
          app,
          from: effectiveFrom,
          to: effectiveTo,
          granularity,
          freshness: freshnessOutput,
          kpis: results.map((result) => {
            const entry = {
              from: result.from,
              to: result.to,
              clampedTo: result.clampedTo,
              summary: result.summary,
              series: result.series
            };
            if (args.breakdown !== void 0) {
              entry.breakdown = result.breakdown ?? [];
            }
            if (result.message !== void 0) {
              entry.message = result.message;
            }
            return entry;
          })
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
            notes,
            results
          ),
          output
        );
      } finally {
        store?.close();
      }
    })
  );
  server.registerTool(
    "reports_sync",
    {
      title: "Sync monthly reports",
      description: "Download Play Console monthly reports (installs, ratings, store performance, crashes, subscriptions, revenue) from Cloud Storage into the local cache. Use it before querying report KPIs when the local cache is empty.",
      inputSchema: z3.object({
        app: z3.string().optional().describe(
          "Android package name, such as com.example.app. Defaults to every app in the reports bucket."
        ),
        months: z3.number().int().min(1).max(24).default(3).describe("How many recent months to sync, 1 to 24. Defaults to 3.")
      }),
      annotations: { readOnlyHint: true, openWorldHint: true }
    },
    async (args) => guard(async () => {
      if (config.reportsBucket === null) {
        return errorResult(
          "No Reports bucket configured. Set the Reports bucket in the plugin settings (CLAUDE_PLUGIN_OPTION_REPORTS_BUCKET), then run reports_sync again."
        );
      }
      const app = resolveApp(args.app, config.defaultPackage);
      const { openStore } = await import("./chunks/store-I54BJOTN.js");
      const { syncReports } = await import("./chunks/reports-2JDUBNWS.js");
      const store = openStore(resolveDataDir(config));
      try {
        const result = await syncReports(client, store, {
          bucket: config.reportsBucket,
          apps: app === null ? void 0 : [app],
          months: args.months ?? 3,
          now: clock()
        });
        const lines = [
          "# Reports sync",
          "",
          `Bucket: ${config.reportsBucket}`,
          `Downloaded ${result.downloaded}, skipped ${result.skipped}, stored ${result.points} points.`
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
          "| --- | --- | --- | --- | ---: |"
        );
        for (const entry of result.coverage) {
          lines.push(
            `| ${cell(entry.app)} | ${entry.kpi} | ${entry.from} | ${entry.to} | ${entry.points} |`
          );
        }
        if (result.coverage.length === 0) {
          lines.push("| \u2014 | \u2014 | \u2014 | \u2014 | \u2014 |");
        }
        return textResult(lines.join("\n"), { ...result });
      } finally {
        store.close();
      }
    })
  );
  server.registerTool(
    "vitals_anomalies",
    {
      title: "Vitals anomalies",
      description: "List Android vitals anomalies detected for an app. Use it to see spikes Google flagged in crash or ANR metrics.",
      inputSchema: z3.object({
        app: z3.string().optional().describe(
          "Android package name, such as com.example.app. Defaults to the plugin's default package."
        ),
        from: z3.string().regex(DATE_PATTERN).optional().describe(
          "Earliest day to include, YYYY-MM-DD. Defaults to 28 days before today."
        )
      }),
      annotations: { readOnlyHint: true, openWorldHint: true }
    },
    async (args) => guard(async () => {
      const app = resolveApp(args.app, config.defaultPackage);
      if (app === null) {
        return errorResult(
          "No app given. Pass app or set the default package (CLAUDE_PLUGIN_OPTION_DEFAULT_PACKAGE)."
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
            (kpi) => kpi.metricSet === anomaly.metricSet && kpi.apiMetric === anomaly.metric
          );
          const value = def === void 0 ? String(anomaly.value) : formatValue(def.unit, anomaly.value);
          const period = anomaly.end === "" ? anomaly.start : `${anomaly.start} to ${anomaly.end}`;
          lines.push(
            `- ${anomaly.metricSet} \xB7 ${anomaly.metric} = ${value} \xB7 ${period} \xB7 ${dimensionsLabel(
              anomaly.dims
            )}`
          );
        }
      }
      return textResult(lines.join("\n"), { app, from, anomalies });
    })
  );
  server.registerTool(
    "vitals_top_issues",
    {
      title: "Top vitals issues",
      description: "List the top error issues in Android vitals by affected users or report count. Use it to find the crashes and ANRs behind a stability change.",
      inputSchema: z3.object({
        app: z3.string().optional().describe(
          "Android package name, such as com.example.app. Defaults to the plugin's default package."
        ),
        from: z3.string().regex(DATE_PATTERN).optional().describe("Earliest day to include, YYYY-MM-DD. Defaults to 7 days before to."),
        to: z3.string().regex(DATE_PATTERN).optional().describe("Latest day to include, YYYY-MM-DD. Defaults to today."),
        type: z3.enum(["CRASH", "ANR"]).optional().describe("Issue type to include, CRASH or ANR. Defaults to both."),
        orderBy: z3.enum(["users", "reports"]).default("users").describe("Sort by affected users or error reports. Defaults to users."),
        limit: z3.number().int().min(1).max(50).default(10).describe("Maximum number of issues to return, 1 to 50. Defaults to 10.")
      }),
      annotations: { readOnlyHint: true, openWorldHint: true }
    },
    async (args) => guard(async () => {
      const app = resolveApp(args.app, config.defaultPackage);
      if (app === null) {
        return errorResult(
          "No app given. Pass app or set the default package (CLAUDE_PLUGIN_OPTION_DEFAULT_PACKAGE)."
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
        limit
      });
      const lines = [
        `# Top vitals issues for ${app}`,
        "",
        `${from} to ${to}, ordered by ${orderBy}.`,
        "",
        "| # | Type | Cause | Location | Users | Reports | Versions | Link |",
        "| ---: | --- | --- | --- | ---: | ---: | --- | --- |"
      ];
      issues.forEach((issue, index) => {
        const versions = issue.firstVersion === null && issue.lastVersion === null ? "\u2014" : `${issue.firstVersion ?? "?"}\u2013${issue.lastVersion ?? "?"}`;
        const link = issue.uri === null ? "\u2014" : `[Play Console](${issue.uri})`;
        lines.push(
          `| ${index + 1} | ${issue.type} | ${cell(issue.cause)} | ${cell(
            issue.location
          )} | ${formatValue("count", issue.distinctUsers)} | ${formatValue(
            "count",
            issue.errorReportCount
          )} | ${versions} | ${link} |`
        );
      });
      if (issues.length === 0) {
        lines.push("", "No issues found.");
      }
      return textResult(lines.join("\n"), { app, from, to, issues });
    })
  );
  server.registerTool(
    "reviews_list",
    {
      title: "List reviews",
      description: "List recent user reviews with stars, version, language and any developer reply. Use it to read what users say about a release or find reviews to answer.",
      inputSchema: z3.object({
        app: z3.string().optional().describe(
          "Android package name, such as com.example.app. Defaults to the plugin's default package."
        ),
        stars: z3.array(z3.number().int().min(1).max(5)).optional().describe(
          "Only include reviews with these star ratings, each 1 to 5, such as [1, 2, 3]. Defaults to every rating."
        ),
        language: z3.string().optional().describe(
          "Only include reviews whose reviewer language matches this code, such as en or de. Defaults to every language."
        ),
        versionCode: z3.number().int().optional().describe(
          "Only include reviews written on this app version code, such as 1252. Defaults to every version."
        ),
        unansweredOnly: z3.boolean().optional().describe("Only include reviews without a developer reply. Defaults to false."),
        translationLanguage: z3.string().optional().describe(
          "Language code to translate review text into, such as en. Defaults to Google's automatic translation."
        ),
        limit: z3.number().int().min(1).max(100).default(30).describe(
          "Maximum number of reviews to return after filtering, 1 to 100. Defaults to 30."
        )
      }),
      annotations: { readOnlyHint: true, openWorldHint: true }
    },
    async (args) => guard(async () => {
      const app = resolveApp(args.app, config.defaultPackage);
      if (app === null) {
        return errorResult(
          "No app given. Pass app or set the default package (CLAUDE_PLUGIN_OPTION_DEFAULT_PACKAGE)."
        );
      }
      const reviews = await listReviews(client, app, {
        translationLanguage: args.translationLanguage
      });
      const filtered = reviews.filter((review) => args.stars === void 0 || args.stars.includes(review.stars)).filter(
        (review) => args.language === void 0 || review.language === args.language
      ).filter(
        (review) => args.versionCode === void 0 || review.versionCode === args.versionCode
      ).filter((review) => args.unansweredOnly !== true || review.reply === null).slice(0, args.limit ?? 30);
      return textResult(renderReviewsList(app, filtered), {
        app,
        count: filtered.length,
        reviews: filtered
      });
    })
  );
  server.registerTool(
    "reviews_summary",
    {
      title: "Summarize reviews",
      description: "Summarize recent reviews with the star distribution, unanswered counts and top versions and languages. Use it to see the rating mix before reading individual reviews.",
      inputSchema: z3.object({
        app: z3.string().optional().describe(
          "Android package name, such as com.example.app. Defaults to the plugin's default package."
        )
      }),
      annotations: { readOnlyHint: true, openWorldHint: true }
    },
    async (args) => guard(async () => {
      const app = resolveApp(args.app, config.defaultPackage);
      if (app === null) {
        return errorResult(
          "No app given. Pass app or set the default package (CLAUDE_PLUGIN_OPTION_DEFAULT_PACKAGE)."
        );
      }
      const summary = summarizeReviews(app, await listReviews(client, app));
      return textResult(renderReviewsSummary(summary), { ...summary });
    })
  );
  server.registerTool(
    "release_status",
    {
      title: "Release status",
      description: "Show every track with its releases, statuses, version codes and rollout percentages. Use it to check what is live or in a staged rollout.",
      inputSchema: z3.object({
        app: z3.string().optional().describe(
          "Android package name, such as com.example.app. Defaults to the plugin's default package."
        )
      }),
      annotations: { readOnlyHint: true, openWorldHint: true }
    },
    async (args) => guard(async () => {
      const app = resolveApp(args.app, config.defaultPackage);
      if (app === null) {
        return errorResult(
          "No app given. Pass app or set the default package (CLAUDE_PLUGIN_OPTION_DEFAULT_PACKAGE)."
        );
      }
      const tracks = await getTracks(client, app);
      return textResult(renderReleaseStatus(app, tracks), { app, tracks });
    })
  );
  server.registerTool(
    "review_reply",
    {
      title: "Reply to a review",
      description: "Post or update the public developer reply to one review and return the posted reply. Use it only after the user approves the exact text and write actions are enabled.",
      inputSchema: z3.object({
        app: z3.string().optional().describe(
          "Android package name, such as com.example.app. Defaults to the plugin's default package."
        ),
        reviewId: z3.string().min(1).describe("Review id from reviews_list, such as gp:AOqpTOH... . Required."),
        text: z3.string().min(1).max(350).describe("Public reply text, 1 to 350 characters.")
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true
      }
    },
    async (args) => guard(async () => {
      if (!config.enableWrites) {
        return errorResult(
          "Write actions are disabled. Turn on 'Enable write actions' in the plugin settings."
        );
      }
      const app = resolveApp(args.app, config.defaultPackage);
      if (app === null) {
        return errorResult(
          "No app given. Pass app or set the default package (CLAUDE_PLUGIN_OPTION_DEFAULT_PACKAGE)."
        );
      }
      const posted = await replyToReview(client, app, args.reviewId, args.text);
      const lines = [`Reply posted to review ${posted.reviewId} on ${app}.`];
      if (posted.lastModified !== null) {
        lines.push("", `Posted at ${posted.lastModified}.`);
      }
      lines.push("", `> ${posted.text}`);
      return textResult(lines.join("\n"), { app, ...posted });
    })
  );
  server.registerTool(
    "rollout_update",
    {
      title: "Update a rollout",
      description: "Change the user fraction, halt, resume or complete the active release on a track. Use it only when the user asks for the change and write actions are enabled.",
      inputSchema: z3.object({
        app: z3.string().optional().describe(
          "Android package name, such as com.example.app. Defaults to the plugin's default package."
        ),
        track: z3.string().default("production").describe("Track id to change, such as production or beta. Defaults to production."),
        action: z3.enum(["set_fraction", "halt", "resume", "complete"]).describe(
          "Rollout change to apply: set_fraction, halt, resume or complete."
        ),
        fraction: z3.number().optional().describe(
          "New user fraction for set_fraction, greater than 0 and less than 1, such as 0.1. Required for set_fraction."
        )
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true
      }
    },
    async (args) => guard(async () => {
      if (!config.enableWrites) {
        return errorResult(
          "Write actions are disabled. Turn on 'Enable write actions' in the plugin settings."
        );
      }
      const app = resolveApp(args.app, config.defaultPackage);
      if (app === null) {
        return errorResult(
          "No app given. Pass app or set the default package (CLAUDE_PLUGIN_OPTION_DEFAULT_PACKAGE)."
        );
      }
      const track = args.track ?? "production";
      const change = await updateRollout(client, app, {
        track,
        action: args.action,
        fraction: args.fraction
      });
      const lines = [
        `# Rollout ${args.action} on ${app} (${track})`,
        "",
        "| | Status | Rollout | Version codes |",
        "| --- | --- | ---: | --- |",
        `| Before | ${change.before.status} | ${rolloutPercent(
          change.before.status,
          change.before.userFraction
        )} | ${change.before.versionCodes.length === 0 ? "\u2014" : change.before.versionCodes.join(", ")} |`,
        `| After | ${change.after.status} | ${rolloutPercent(
          change.after.status,
          change.after.userFraction
        )} | ${change.after.versionCodes.length === 0 ? "\u2014" : change.after.versionCodes.join(", ")} |`
      ];
      return textResult(lines.join("\n"), {
        app,
        track,
        action: args.action,
        before: change.before,
        after: change.after
      });
    })
  );
  return server;
}

// src/index.ts
function quietSqliteWarnings() {
  process.removeAllListeners("warning");
  process.on("warning", (warning) => {
    if (warning.name === "ExperimentalWarning" && warning.message.includes("SQLite")) {
      return;
    }
    console.error(warning);
  });
}
function main() {
  quietSqliteWarnings();
  const config = loadConfig(process.env);
  const client = createClient(config);
  const server = createServer({ config, client });
  server.connectStdio(process.stdin, process.stdout);
  console.error("play-console-insights MCP server ready on stdio");
}
try {
  main();
} catch (error) {
  console.error(error);
  process.exit(1);
}
