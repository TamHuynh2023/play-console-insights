import { readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.dirname(fileURLToPath(import.meta.url));
const outdir = path.join(root, "../plugins/play-console-insights/server/dist");
const SIZE_LIMIT = 262_144;

rmSync(outdir, { recursive: true, force: true });

// why: zod's namespace default export pulls every locale into the shared chunk; only English is used.
const zodLocaleStub = {
  name: "zod-locale-stub",
  setup(context) {
    context.onLoad({ filter: /[/\\]zod[/\\]v4[/\\]locales[/\\]index\.js$/ }, () => ({
      contents: 'export { default as en } from "./en.js";',
      loader: "js",
    }));
  },
};

// why: the MCP SDK only calls this converter for Zod v3 schemas, and every tool schema here is Zod v4.
const zodToJsonSchemaStub = {
  name: "zod-to-json-schema-stub",
  setup(context) {
    context.onResolve({ filter: /^zod-to-json-schema$/ }, () => ({
      path: "zod-to-json-schema",
      namespace: "zod-to-json-schema-stub",
    }));
    context.onLoad({ filter: /.*/, namespace: "zod-to-json-schema-stub" }, () => ({
      contents:
        'export function zodToJsonSchema() { throw new Error("zod-to-json-schema is not bundled: this server registers only Zod v4 schemas."); }',
      loader: "js",
    }));
  },
};

await build({
  plugins: [zodLocaleStub, zodToJsonSchemaStub],
  entryPoints: [path.join(root, "src/index.ts"), path.join(root, "src/monitor.ts")],
  outdir,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  splitting: true,
  entryNames: "[name]",
  chunkNames: "chunks/[name]-[hash]",
  sourcemap: false,
  minify: true,
  legalComments: "external",
  metafile: true,
  banner: {
    js: [
      "// why: bundled CommonJS dependencies expect require, __dirname and __filename.",
      "import { createRequire as __playInsightsCreateRequire } from 'node:module';",
      "import { fileURLToPath as __playInsightsFileURLToPath } from 'node:url';",
      "import { dirname as __playInsightsDirname } from 'node:path';",
      "const require = __playInsightsCreateRequire(import.meta.url);",
      "const __filename = __playInsightsFileURLToPath(import.meta.url);",
      "const __dirname = __playInsightsDirname(__filename);",
    ].join("\n"),
  },
  logLevel: "info",
});

function outputFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...outputFiles(file));
    } else {
      files.push(file);
    }
  }
  return files;
}

let tooLarge = false;
for (const file of outputFiles(outdir).sort()) {
  const bytes = statSync(file).size;
  console.log(`${path.relative(outdir, file)} ${bytes} bytes`);
  if (bytes >= SIZE_LIMIT) {
    tooLarge = true;
  }
}

if (tooLarge) {
  console.error(`Every file in dist/ must be smaller than ${SIZE_LIMIT} bytes.`);
  process.exit(1);
}
