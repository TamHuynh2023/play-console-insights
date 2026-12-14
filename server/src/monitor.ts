import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { getKpi } from "./catalog.js";
import { AuthedClient, type GoogleClient } from "./http.js";
import type { KpiPoint } from "./kpi.js";
import { queryKpis, shiftDate, toDateString } from "./reporting.js";

const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const THRESHOLD_RATIO = 1.3;

export type WatchFile = {
  app: string;
  versionCode: number;
  previousVersionCode: number | null;
  keyFile: string | null;
  startedAt: string;
};

export type WatchInput = {
  app: string;
  versionCode: number;
  previousVersionCode?: number | null;
};

export type WatchState = "normal" | "alert";

export type WatchEvaluation = {
  state: WatchState;
  line: string;
};

export type MonitorState = {
  key: string;
  state: WatchState;
};

export type CheckOptions = {
  clientFor?: (keyFile: string) => GoogleClient;
  now?: () => Date;
};

export type CheckResult = {
  key: string;
  evaluation: WatchEvaluation;
  changed: boolean;
};

const WATCH_METRICS: Array<{ id: string; label: string }> = [
  { id: "user_perceived_crash_rate", label: "crash" },
  { id: "user_perceived_anr_rate", label: "anr" },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isMissingFile(error: unknown): boolean {
  return isRecord(error) && error.code === "ENOENT";
}

function averageValue(points: KpiPoint[]): number | null {
  if (points.length === 0) {
    return null;
  }
  const weighted = points.every(
    (point) => point.users !== undefined && point.users > 0,
  );
  if (!weighted) {
    return points.reduce((sum, point) => sum + point.value, 0) / points.length;
  }
  const totalUsers = points.reduce((sum, point) => sum + (point.users ?? 0), 0);
  return points.reduce((sum, point) => sum + point.value * (point.users ?? 0), 0) / totalUsers;
}

function percent(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}

export function evaluateWatch(points: KpiPoint[], watch: WatchInput): WatchEvaluation {
  const version = String(watch.versionCode);
  const previousVersion = watch.previousVersionCode ?? null;
  for (const metric of WATCH_METRICS) {
    const def = getKpi(metric.id);
    const watched = averageValue(
      points.filter((point) => point.kpi === def.id && point.dims.versionCode === version),
    );
    if (watched === null) {
      continue;
    }
    const previous =
      previousVersion === null
        ? null
        : averageValue(
            points.filter(
              (point) =>
                point.kpi === def.id &&
                point.dims.versionCode === String(previousVersion),
            ),
          );
    const threshold = def.badBehaviorThreshold ?? null;
    const overThreshold = threshold !== null && watched > threshold;
    const worseThanPrevious = previous !== null && watched > previous * THRESHOLD_RATIO;
    if (!overThreshold && !worseThanPrevious) {
      continue;
    }
    const previousLabel = previousVersion === null ? "?" : String(previousVersion);
    const previousText = previous === null ? "—" : percent(previous);
    const thresholdText = threshold === null ? "—" : percent(threshold);
    return {
      state: "alert",
      line: `[play-console-insights] ${watch.app} v${watch.versionCode}: ${metric.label} ${percent(watched)} vs v${previousLabel} ${previousText} (threshold ${thresholdText}) - consider halting the rollout`,
    };
  }
  return {
    state: "normal",
    line: `[play-console-insights] ${watch.app} v${watch.versionCode}: back to normal`,
  };
}

function readWatch(dataDir: string): WatchFile | null {
  const file = path.join(dataDir, "watch.json");
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if (isMissingFile(error)) {
      return null;
    }
    throw error;
  }
  const parsed: unknown = JSON.parse(text);
  if (
    !isRecord(parsed) ||
    typeof parsed.app !== "string" ||
    parsed.app === "" ||
    typeof parsed.versionCode !== "number"
  ) {
    throw new Error("watch.json is missing app or versionCode.");
  }
  const previous = parsed.previousVersionCode;
  const keyFile = parsed.keyFile;
  return {
    app: parsed.app,
    versionCode: parsed.versionCode,
    previousVersionCode: typeof previous === "number" ? previous : null,
    keyFile: typeof keyFile === "string" && keyFile !== "" ? keyFile : null,
    startedAt: typeof parsed.startedAt === "string" ? parsed.startedAt : "",
  };
}

export async function checkWatch(
  dataDir: string,
  previous: MonitorState | null,
  options: CheckOptions = {},
): Promise<CheckResult | null> {
  const watch = readWatch(dataDir);
  if (watch === null) {
    return null;
  }
  if (watch.keyFile === null) {
    throw new Error("watch.json has no keyFile.");
  }
  const key = `${watch.app}\u0000${watch.versionCode}`;
  const baseline = previous !== null && previous.key === key ? previous.state : "normal";
  const clientFor = options.clientFor ?? ((keyFile: string) => new AuthedClient(keyFile));
  const client = clientFor(watch.keyFile);
  const now = options.now?.() ?? new Date();
  const to = toDateString(now);
  const from = shiftDate(to, -1);
  const points = await queryKpis(client, {
    app: watch.app,
    kpis: [getKpi("user_perceived_crash_rate"), getKpi("user_perceived_anr_rate")],
    from,
    to,
    granularity: "hourly",
    breakdown: "versionCode",
  });
  const evaluation = evaluateWatch(points, watch);
  return { key, evaluation, changed: evaluation.state !== baseline };
}

async function runOnce(dataDir: string): Promise<void> {
  const seenErrors = new Set<string>();
  try {
    const result = await checkWatch(dataDir, null);
    if (result !== null && result.changed) {
      process.stdout.write(`${result.evaluation.line}\n`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!seenErrors.has(message)) {
      seenErrors.add(message);
      process.stderr.write(`${message}\n`);
    }
  }
}

async function runLoop(dataDir: string): Promise<void> {
  let previous: MonitorState | null = null;
  const seenErrors = new Set<string>();

  const check = async (): Promise<void> => {
    try {
      const result = await checkWatch(dataDir, previous);
      if (result === null) {
        previous = null;
        return;
      }
      if (result.changed) {
        process.stdout.write(`${result.evaluation.line}\n`);
      }
      previous = { key: result.key, state: result.evaluation.state };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!seenErrors.has(message)) {
        seenErrors.add(message);
        process.stderr.write(`${message}\n`);
      }
    }
  };

  await check();
  const timer = setInterval(() => {
    void check();
  }, CHECK_INTERVAL_MS);
  const stop = (): void => {
    clearInterval(timer);
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const once = args.includes("--once");
  const dataDir = args.find((arg) => arg !== "--once");
  if (dataDir === undefined) {
    process.stderr.write("Usage: node monitor.js <dataDir> [--once]\n");
    process.exit(1);
  }
  if (once) {
    await runOnce(dataDir);
    return;
  }
  await runLoop(dataDir);
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
