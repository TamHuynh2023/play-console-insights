import { loadConfig } from "./config.js";
import { createClient } from "./http.js";
import { createServer } from "./server.js";

function quietSqliteWarnings(): void {
  process.removeAllListeners("warning");
  process.on("warning", (warning: Error) => {
    if (warning.name === "ExperimentalWarning" && warning.message.includes("SQLite")) {
      return;
    }
    console.error(warning);
  });
}

function main(): void {
  quietSqliteWarnings();
  const config = loadConfig(process.env);
  const client = createClient(config);
  const server = createServer({ config, client });
  server.connectStdio(process.stdin, process.stdout);
  console.error("play-console-insights MCP server ready on stdio");
}

try {
  main();
} catch (error: unknown) {
  console.error(error);
  process.exit(1);
}
