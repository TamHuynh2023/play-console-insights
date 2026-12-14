import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, resolveDataDir } from "../src/config.js";
import { FixtureClient } from "../src/http.js";
import type { JsonRpcResponse, ToolResult } from "../src/mcp.js";
import { createServer } from "../src/server.js";

export const fixturesDir = fileURLToPath(new URL("./fixtures", import.meta.url));

export type ToolInfo = {
  name: string;
  title?: string;
  description?: string;
  annotations?: Record<string, boolean>;
  inputSchema: {
    type?: string;
    properties?: Record<string, { description?: string }>;
  };
};

export type Harness = {
  server: ReturnType<typeof createServer>;
  fixtureClient: FixtureClient;
  dataDir: string;
  callTool: (name: string, args: Record<string, unknown>) => Promise<ToolResult>;
  listTools: () => Promise<ToolInfo[]>;
  close: () => Promise<void>;
};

export function textOf(result: ToolResult): string {
  return result.content.map((block) => block.text).join("\n");
}

let nextId = 1;

async function request(
  server: ReturnType<typeof createServer>,
  method: string,
  params?: unknown,
): Promise<unknown> {
  const id = nextId;
  nextId += 1;
  const response: JsonRpcResponse | null = await server.handle({
    jsonrpc: "2.0",
    id,
    method,
    params,
  });
  if (response === null) {
    throw new Error(`No response for ${method}.`);
  }
  if (response.error !== undefined) {
    throw new Error(`${method} failed: ${response.error.message}`);
  }
  return response.result;
}

export async function createHarness(env: Record<string, string> = {}): Promise<Harness> {
  const createdDir = mkdtempSync(path.join(tmpdir(), "pci-tools-"));
  const fixtureClient = new FixtureClient(fixturesDir);
  const config = loadConfig({
    PCI_FIXTURES: fixturesDir,
    CLAUDE_PLUGIN_DATA: createdDir,
    ...env,
  });
  const dataDir = resolveDataDir(config);
  const server = createServer({
    config,
    client: fixtureClient,
    now: new Date("2026-12-14T12:00:00Z"),
  });
  return {
    server,
    fixtureClient,
    dataDir,
    callTool: async (name, args) =>
      (await request(server, "tools/call", { name, arguments: args })) as ToolResult,
    listTools: async () => {
      const result = (await request(server, "tools/list")) as { tools: ToolInfo[] };
      return result.tools;
    },
    close: async () => {
      rmSync(createdDir, { recursive: true, force: true });
    },
  };
}
