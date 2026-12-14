import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const serverRoot = fileURLToPath(new URL("..", import.meta.url));
const distEntry = path.join(
  serverRoot,
  "../plugins/play-console-insights/server/dist/index.js",
);
const fixturesDir = fileURLToPath(new URL("./fixtures", import.meta.url));

let dataDir = "";
let client: Client | null = null;

function textOf(result: unknown): string {
  const parsed = CallToolResultSchema.parse(result);
  return parsed.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .filter((text) => text !== "")
    .join("\n");
}

function connectedClient(): Client {
  if (client === null) {
    throw new Error("The MCP client is not connected.");
  }
  return client;
}

beforeAll(async () => {
  execFileSync("npm", ["run", "build"], {
    cwd: serverRoot,
    stdio: "pipe",
    timeout: 180_000,
  });
  dataDir = mkdtempSync(path.join(tmpdir(), "pci-conformance-"));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [distEntry],
    env: {
      PCI_FIXTURES: fixturesDir,
      CLAUDE_PLUGIN_DATA: dataDir,
    },
    stderr: "pipe",
  });
  client = new Client({ name: "play-console-insights-conformance", version: "1.0.0" });
  await client.connect(transport);
}, 240_000);

afterAll(async () => {
  if (client !== null) {
    await client.close();
  }
  if (dataDir !== "") {
    rmSync(dataDir, { recursive: true, force: true });
  }
});

describe("MCP SDK conformance", () => {
  it("lists all 11 tools with object input schemas", async () => {
    const listing = await connectedClient().listTools();
    expect(listing.tools.map((tool) => tool.name).sort()).toEqual([
      "apps_list",
      "kpi_catalog",
      "kpi_query",
      "release_status",
      "reports_sync",
      "review_reply",
      "reviews_list",
      "reviews_summary",
      "rollout_update",
      "vitals_anomalies",
      "vitals_top_issues",
    ]);
    for (const tool of listing.tools) {
      expect(tool.inputSchema.type, tool.name).toBe("object");
      expect(tool.description?.trim(), tool.name).toBeTruthy();
    }
  }, 30_000);

  it("serves kpi_catalog and apps_list to the official client", async () => {
    const active = connectedClient();
    const catalog = await active.callTool({ name: "kpi_catalog", arguments: {} });
    expect(catalog.isError).toBeFalsy();
    expect(textOf(catalog)).toContain("user_perceived_crash_rate");

    const apps = await active.callTool({ name: "apps_list", arguments: {} });
    expect(apps.isError).toBeFalsy();
    expect(textOf(apps)).toContain("com.example.app");
  }, 30_000);
});
