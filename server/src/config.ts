import { z } from "zod";

export type Config = {
  keyFile: string | null;
  reportsBucket: string | null;
  defaultPackage: string | null;
  enableWrites: boolean;
  fixturesDir: string | null;
};

const rawConfigSchema = z.object({
  PLAY_INSIGHTS_KEY_FILE: z.string().optional(),
  PLAY_INSIGHTS_GCS_BUCKET: z.string().optional(),
  PLAY_INSIGHTS_DEFAULT_PACKAGE: z.string().optional(),
  PLAY_INSIGHTS_ENABLE_WRITES: z.string().optional(),
  PLAY_INSIGHTS_FIXTURES: z.string().optional(),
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
    PLAY_INSIGHTS_KEY_FILE: env.PLAY_INSIGHTS_KEY_FILE,
    PLAY_INSIGHTS_GCS_BUCKET: env.PLAY_INSIGHTS_GCS_BUCKET,
    PLAY_INSIGHTS_DEFAULT_PACKAGE: env.PLAY_INSIGHTS_DEFAULT_PACKAGE,
    PLAY_INSIGHTS_ENABLE_WRITES: env.PLAY_INSIGHTS_ENABLE_WRITES,
    PLAY_INSIGHTS_FIXTURES: env.PLAY_INSIGHTS_FIXTURES,
  });

  return {
    keyFile: clean(raw.PLAY_INSIGHTS_KEY_FILE),
    reportsBucket: clean(raw.PLAY_INSIGHTS_GCS_BUCKET),
    defaultPackage: clean(raw.PLAY_INSIGHTS_DEFAULT_PACKAGE),
    enableWrites: raw.PLAY_INSIGHTS_ENABLE_WRITES === "true",
    fixturesDir: clean(raw.PLAY_INSIGHTS_FIXTURES),
  };
}
