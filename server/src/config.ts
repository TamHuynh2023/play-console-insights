import { homedir } from "node:os";
import path from "node:path";

export type Config = {
  serviceAccountKey: string | null;
  reportsBucket: string | null;
  defaultPackage: string | null;
  enableWrites: boolean;
  fixturesDir: string | null;
  dataDir: string | null;
};

const unsubstituted = /^\$\{[^}]+\}$/;

function clean(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed === "" || unsubstituted.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  return {
    serviceAccountKey: clean(env.CLAUDE_PLUGIN_OPTION_SERVICE_ACCOUNT_KEY),
    reportsBucket: clean(env.CLAUDE_PLUGIN_OPTION_REPORTS_BUCKET),
    defaultPackage: clean(env.CLAUDE_PLUGIN_OPTION_DEFAULT_PACKAGE),
    enableWrites: env.CLAUDE_PLUGIN_OPTION_ENABLE_WRITE_TOOLS === "true",
    fixturesDir: clean(env.PCI_FIXTURES),
    dataDir: clean(env.CLAUDE_PLUGIN_DATA),
  };
}

export const DEFAULT_DATA_DIR = path.join(homedir(), ".play-console-insights");

export function resolveDataDir(config: Config): string {
  return config.dataDir ?? DEFAULT_DATA_DIR;
}
