import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";

export type Config = {
  keyFile: string | null;
  reportsBucket: string | null;
  defaultPackage: string | null;
  enableWrites: boolean;
  fixturesDir: string | null;
  dataDir: string | null;
};

const rawConfigSchema = z.object({
  PCI_KEY_FILE: z.string().optional(),
  PCI_GCS_BUCKET: z.string().optional(),
  PCI_DEFAULT_PACKAGE: z.string().optional(),
  PCI_ENABLE_WRITES: z.string().optional(),
  PCI_FIXTURES: z.string().optional(),
  PCI_DATA_DIR: z.string().optional(),
});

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
  const raw = rawConfigSchema.parse({
    PCI_KEY_FILE: env.PCI_KEY_FILE,
    PCI_GCS_BUCKET: env.PCI_GCS_BUCKET,
    PCI_DEFAULT_PACKAGE: env.PCI_DEFAULT_PACKAGE,
    PCI_ENABLE_WRITES: env.PCI_ENABLE_WRITES,
    PCI_FIXTURES: env.PCI_FIXTURES,
    PCI_DATA_DIR: env.PCI_DATA_DIR,
  });

  return {
    keyFile: clean(raw.PCI_KEY_FILE),
    reportsBucket: clean(raw.PCI_GCS_BUCKET),
    defaultPackage: clean(raw.PCI_DEFAULT_PACKAGE),
    enableWrites: raw.PCI_ENABLE_WRITES === "true",
    fixturesDir: clean(raw.PCI_FIXTURES),
    dataDir: clean(raw.PCI_DATA_DIR),
  };
}

export const DEFAULT_DATA_DIR = path.join(homedir(), ".play-console-insights");

export function resolveDataDir(config: Config): string {
  return config.dataDir ?? DEFAULT_DATA_DIR;
}
