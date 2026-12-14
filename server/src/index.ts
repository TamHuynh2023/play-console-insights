import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { createClient } from "./http.js";
import { createServer } from "./server.js";

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const client = createClient(config);
  const server = createServer({ config, client });
  await server.connect(new StdioServerTransport());
  console.error("play-console-insights MCP server ready on stdio");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
