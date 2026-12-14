import { createInterface } from "node:readline";
import type { ZodError, ZodObject, ZodType, infer as ZodInfer } from "zod";

const { z } = await import("zod");

export type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

export type ToolAnnotations = {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
};

export type JsonRpcError = {
  code: number;
  message: string;
  data?: unknown;
};

export type JsonRpcResponse = {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: JsonRpcError;
};

type JsonRpcId = string | number | null;

type ToolDefinition<Schema extends ZodObject> = {
  title?: string;
  description: string;
  inputSchema: Schema;
  annotations: ToolAnnotations;
};

type RegisteredTool = {
  name: string;
  title?: string;
  description: string;
  inputSchema: ZodType;
  annotations: ToolAnnotations;
  handler: (args: unknown) => Promise<ToolResult>;
};

const SUPPORTED_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;

type ProtocolVersion = (typeof SUPPORTED_PROTOCOL_VERSIONS)[number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function idOf(message: unknown): JsonRpcId {
  if (isRecord(message) && (typeof message.id === "string" || typeof message.id === "number")) {
    return message.id;
  }
  return null;
}

function errorResponse(id: JsonRpcId, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function thrownResult(error: unknown): ToolResult {
  const text = error instanceof Error ? error.message : String(error);
  return { isError: true, content: [{ type: "text", text }] };
}

function invalidArgumentsResult(error: ZodError): ToolResult {
  const issues = error.issues.map((issue) => {
    const path = issue.path.length > 0 ? `${issue.path.map(String).join(".")}: ` : "";
    return `${path}${issue.message}`;
  });
  return {
    isError: true,
    content: [{ type: "text", text: ["Invalid arguments.", ...issues].join("\n") }],
  };
}

function protocolVersionFor(params: unknown): ProtocolVersion {
  const requested =
    isRecord(params) && typeof params.protocolVersion === "string"
      ? params.protocolVersion
      : null;
  return SUPPORTED_PROTOCOL_VERSIONS.find((version) => version === requested) ?? "2025-06-18";
}

export class ToolServer {
  private readonly info: { name: string; version: string };
  private readonly tools = new Map<string, RegisteredTool>();

  constructor(info: { name: string; version: string }) {
    this.info = info;
  }

  registerTool<Schema extends ZodObject>(
    name: string,
    definition: ToolDefinition<Schema>,
    handler: (args: ZodInfer<Schema>) => Promise<ToolResult>,
  ): void {
    this.tools.set(name, {
      name,
      title: definition.title,
      description: definition.description,
      inputSchema: definition.inputSchema,
      annotations: definition.annotations,
      handler: handler as unknown as (args: unknown) => Promise<ToolResult>,
    });
  }

  async handle(message: unknown): Promise<JsonRpcResponse | null> {
    try {
      return await this.dispatch(message);
    } catch {
      return errorResponse(idOf(message), -32603, "Internal error");
    }
  }

  connectStdio(stdin: NodeJS.ReadableStream, stdout: NodeJS.WritableStream): void {
    const lines = createInterface({ input: stdin, crlfDelay: Infinity });
    lines.on("line", (line) => {
      if (line.trim() === "") {
        return;
      }
      let message: unknown;
      try {
        message = JSON.parse(line) as unknown;
      } catch {
        stdout.write(
          `${JSON.stringify(errorResponse(null, -32700, "Parse error"))}\n`,
        );
        return;
      }
      void this.handle(message).then((response) => {
        if (response !== null) {
          stdout.write(`${JSON.stringify(response)}\n`);
        }
      });
    });
  }

  private async dispatch(message: unknown): Promise<JsonRpcResponse | null> {
    if (!isRecord(message)) {
      return errorResponse(idOf(message), -32600, "Invalid Request");
    }
    const method = message.method;
    if (typeof method !== "string") {
      return errorResponse(idOf(message), -32600, "Invalid Request");
    }
    if (message.id === undefined) {
      return null;
    }
    const id = idOf(message);
    switch (method) {
      case "initialize":
        return { jsonrpc: "2.0", id, result: this.initializeResult(message.params) };
      case "ping":
        return { jsonrpc: "2.0", id, result: {} };
      case "tools/list":
        return { jsonrpc: "2.0", id, result: { tools: this.listTools() } };
      case "tools/call":
        return this.callTool(id, message.params);
      default:
        return errorResponse(id, -32601, `Method not found: ${method}`);
    }
  }

  private initializeResult(params: unknown): Record<string, unknown> {
    return {
      protocolVersion: protocolVersionFor(params),
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: this.info.name, version: this.info.version },
    };
  }

  private listTools(): Array<Record<string, unknown>> {
    return [...this.tools.values()].map((tool) => {
      const entry: Record<string, unknown> = {
        name: tool.name,
        description: tool.description,
        inputSchema: z.toJSONSchema(tool.inputSchema, { target: "draft-7" }),
        annotations: tool.annotations,
      };
      if (tool.title !== undefined) {
        entry.title = tool.title;
      }
      return entry;
    });
  }

  private async callTool(id: JsonRpcId, params: unknown): Promise<JsonRpcResponse> {
    if (!isRecord(params) || typeof params.name !== "string") {
      return errorResponse(id, -32602, "Invalid params: tools/call requires a tool name.");
    }
    const tool = this.tools.get(params.name);
    if (tool === undefined) {
      return errorResponse(id, -32602, `Unknown tool: ${params.name}`);
    }
    const args: unknown = isRecord(params.arguments) ? params.arguments : {};
    const parsed = tool.inputSchema.safeParse(args);
    if (!parsed.success) {
      return { jsonrpc: "2.0", id, result: invalidArgumentsResult(parsed.error) };
    }
    try {
      const result = await tool.handler(parsed.data);
      return { jsonrpc: "2.0", id, result };
    } catch (error) {
      return { jsonrpc: "2.0", id, result: thrownResult(error) };
    }
  }
}
