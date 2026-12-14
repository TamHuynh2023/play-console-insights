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

async function main(): Promise<void> {
  quietSqliteWarnings();
  const config = loadConfig(process.env);
  const client = createClient(config);
  const server = createServer({ config, client });
  const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");
  await server.connect(new StdioServerTransport());
  console.error("play-console-insights MCP server ready on stdio");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
