import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.dirname(fileURLToPath(import.meta.url));
const outdir = path.join(root, "../plugins/play-console-insights/server/dist");
const noticesPath = path.join(outdir, "THIRD_PARTY_NOTICES.txt");
const SIZE_LIMIT = 262_144;
const ALLOWED_LICENSES = new Set([
  "MIT",
  "ISC",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "Apache-2.0",
  "0BSD",
  "Unlicense",
  "BlueOak-1.0.0",
  "Python-2.0",
  "CC0-1.0",
]);
const LICENSE_FILE = /^(licen[cs]e|copying)(\.(md|txt))?$/i;
const SEPARATOR = "-".repeat(80);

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

const buildResult = await build({
  plugins: [zodLocaleStub, zodToJsonSchemaStub],
  entryPoints: [path.join(root, "src/index.ts"), path.join(root, "src/monitor.ts")],
  absWorkingDir: root,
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
  legalComments: "none",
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

function findPackageRoot(file) {
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    const manifestPath = path.join(dir, "package.json");
    if (existsSync(manifestPath)) {
      try {
        const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
        if (typeof manifest.name === "string" && manifest.name.length > 0) {
          return dir;
        }
      } catch {}
    }
    if (path.dirname(dir) === dir) {
      return undefined;
    }
  }
}

function packageLicense(pkg) {
  if (typeof pkg.license === "string") {
    return pkg.license.trim();
  }
  if (pkg.license && typeof pkg.license.type === "string") {
    return pkg.license.type.trim();
  }
  if (Array.isArray(pkg.licenses)) {
    const ids = pkg.licenses
      .map((entry) => (typeof entry === "string" ? entry : entry?.type))
      .filter((entry) => typeof entry === "string" && entry.trim().length > 0);
    if (ids.length > 0) {
      return ids.map((entry) => entry.trim()).join(" OR ");
    }
  }
  return undefined;
}

function packageSource(pkg) {
  const repository = pkg.repository;
  const raw = typeof repository === "string" ? repository : repository?.url;
  if (typeof raw === "string" && raw.trim()) {
    let url = raw.trim();
    if (/^[\w.-]+\/[\w.-]+$/.test(url)) {
      url = `https://github.com/${url}`;
    } else if (/^(github|gitlab|bitbucket):/i.test(url)) {
      const separatorIndex = url.indexOf(":");
      const host = url.slice(0, separatorIndex).toLowerCase();
      const hostname = host === "bitbucket" ? "bitbucket.org" : `${host}.com`;
      url = `https://${hostname}/${url.slice(separatorIndex + 1).replace(/^\/+/, "")}`;
    }
    url = url
      .replace(/^git\+/, "")
      .replace(/^git:\/\//i, "https://")
      .replace(/^ssh:\/\/git@/i, "https://")
      .replace(/^git@([^:]+):/i, "https://$1/")
      .replace(/\.git$/, "");
    return url;
  }
  if (typeof pkg.homepage === "string" && pkg.homepage.trim()) {
    return pkg.homepage.trim();
  }
  return undefined;
}

function licenseTextFor(packageRoot) {
  const entries = readdirSync(packageRoot, { withFileTypes: true })
    .filter((entry) => entry.isFile() && LICENSE_FILE.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  return entries.length > 0 ? readFileSync(path.join(packageRoot, entries[0]), "utf8") : undefined;
}

const packages = new Map();
for (const inputPath of Object.keys(buildResult.metafile.inputs)) {
  const file = path.resolve(root, inputPath);
  if (!file.split(path.sep).includes("node_modules")) {
    continue;
  }
  const packageRoot = findPackageRoot(file);
  if (!packageRoot) {
    continue;
  }
  const manifest = JSON.parse(readFileSync(path.join(packageRoot, "package.json"), "utf8"));
  const version = typeof manifest.version === "string" && manifest.version ? manifest.version : "unknown";
  const key = `${manifest.name}@${version}`;
  if (!packages.has(key)) {
    packages.set(key, {
      name: manifest.name,
      version,
      license: packageLicense(manifest),
      source: packageSource(manifest),
      text: licenseTextFor(packageRoot),
    });
  }
}

const sortedPackages = [...packages.values()].sort(
  (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
);
const offenders = sortedPackages.filter((pkg) => !pkg.license || !ALLOWED_LICENSES.has(pkg.license));
if (offenders.length > 0) {
  for (const pkg of offenders) {
    console.error(
      `Bundled package ${pkg.name}@${pkg.version} has ${pkg.license ? `an unsupported license (${pkg.license})` : "no license"}.`,
    );
  }
  process.exit(1);
}

const header =
  "This bundle includes the following third-party packages. The list is generated from the modules esbuild bundled, and each entry gives the package version, its license identifier, the source URL declared by the package, and the license text shipped with the package.";
const entries = sortedPackages.map((pkg) => {
  const missingText = pkg.source
    ? `License text not included in the package; see ${pkg.source}.`
    : "License text not included in the package.";
  const lines = [`${pkg.name}@${pkg.version}`, `License: ${pkg.license}`];
  if (pkg.source) {
    lines.push(`Source: ${pkg.source}`);
  }
  lines.push("", pkg.text && pkg.text.trim() ? pkg.text.trimEnd() : missingText, SEPARATOR);
  return lines.join("\n");
});
writeFileSync(noticesPath, `${header}\n\n${entries.join("\n\n")}\n`);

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
