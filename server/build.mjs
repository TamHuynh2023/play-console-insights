import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));

await build({
  entryPoints: [path.join(root, "src/index.ts")],
  outfile: path.join(root, "../plugins/play-console-insights/server/dist/index.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: false,
  minify: true,
  legalComments: "external",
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
