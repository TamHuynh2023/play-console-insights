import { z } from "zod";

export type Config = {
  keyFile: string | null;
  reportsBucket: string | null;
  defaultPackage: string | null;
  enableWrites: boolean;
  fixturesDir: string | null;
};

const rawConfigSchema = z.object({
  PCI_KEY_FILE: z.string().optional(),
  PCI_GCS_BUCKET: z.string().optional(),
  PCI_DEFAULT_PACKAGE: z.string().optional(),
  PCI_ENABLE_WRITES: z.string().optional(),
  PCI_FIXTURES: z.string().optional(),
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
  });

  return {
    keyFile: clean(raw.PCI_KEY_FILE),
    reportsBucket: clean(raw.PCI_GCS_BUCKET),
    defaultPackage: clean(raw.PCI_DEFAULT_PACKAGE),
    enableWrites: raw.PCI_ENABLE_WRITES === "true",
    fixturesDir: clean(raw.PCI_FIXTURES),
  };
}
