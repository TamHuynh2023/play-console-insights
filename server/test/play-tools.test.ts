import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { FixtureClient } from "../src/http.js";
import { createServer } from "../src/server.js";

const fixturesDir = fileURLToPath(new URL("./fixtures", import.meta.url));

type Harness = {
  client: Client;
  fixtureClient: FixtureClient;
  dataDir: string;
  close: () => Promise<void>;
};

async function harness(env: Record<string, string> = {}): Promise<Harness> {
  const dataDir = mkdtempSync(path.join(tmpdir(), "pci-play-"));
  const fixtureClient = new FixtureClient(fixturesDir);
  const config = loadConfig({ PCI_FIXTURES: fixturesDir, PCI_DATA_DIR: dataDir, ...env });
  const server = createServer({
    config,
    client: fixtureClient,
    now: new Date("2026-12-14T12:00:00Z"),
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "play-console-insights-test", version: "1.0.0" });
  await client.connect(clientTransport);
  return {
    client,
    fixtureClient,
    dataDir,
    close: async () => {
      await client.close();
      await server.close();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<CallToolResult> {
  return (await client.callTool({ name, arguments: args })) as CallToolResult;
}

function textOf(result: CallToolResult): string {
  return result.content
    .filter((block): block is { type: "text"; text: string } => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

type ReviewListData = {
  app: string;
  count: number;
  reviews: Array<{ id: string; stars: number; reply: unknown }>;
};

type ReviewSummaryData = {
  app: string;
  count: number;
  averageStars: number | null;
  distribution: Array<{ stars: number; count: number }>;
  unanswered: number;
  unansweredLowStars: number;
  versions: Array<{ versionCode: number | null; count: number }>;
  languages: Array<{ language: string; count: number }>;
  oldest: string | null;
  newest: string | null;
};

type ReleasesData = {
  app: string;
  tracks: Array<{
    track: string;
    releases: Array<{ status: string; userFraction: number | null }>;
  }>;
};

type RolloutData = {
  before: { status: string; userFraction: number | null; versionCodes: string[] };
  after: { status: string; userFraction: number | null; versionCodes: string[] };
};

describe("reviews_list", () => {
  it("lists all fixture reviews with the 7-day warning", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "reviews_list", { app: "com.example.app" });
      expect(result.isError).toBeFalsy();
      const data = result.structuredContent as ReviewListData;
      expect(data.count).toBe(12);
      expect(data.reviews).toHaveLength(12);
      expect(data.reviews[0]?.id).toBe("review-1");
      const text = textOf(result);
      expect(text).toContain("about the last 7 days");
      expect(text).toContain("★★★★★ 5/5");
      expect(text).toContain("> Reply (2026-12-04): Thanks for the kind words, Alice!");
    } finally {
      await close();
    }
  });

  it("applies star, language, version and unanswered filters before the limit", async () => {
    const { client, close } = await harness();
    try {
      const unfiltered = await callTool(client, "reviews_list", {
        app: "com.example.app",
        stars: [1, 2, 3],
        unansweredOnly: true,
      });
      expect((unfiltered.structuredContent as ReviewListData).count).toBe(5);

      const filtered = await callTool(client, "reviews_list", {
        app: "com.example.app",
        stars: [1, 2, 3],
        unansweredOnly: true,
        language: "en",
        versionCode: 1250,
        limit: 2,
      });
      const data = filtered.structuredContent as ReviewListData;
      expect(data.count).toBe(2);
      expect(data.reviews.map((review) => review.id)).toEqual(["review-3", "review-9"]);
    } finally {
      await close();
    }
  });

});

describe("reviews_summary", () => {
  it("counts stars, versions, languages and unanswered reviews", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "reviews_summary", { app: "com.example.app" });
      expect(result.isError).toBeFalsy();
      const data = result.structuredContent as ReviewSummaryData;
      expect(data.count).toBe(12);
      expect(data.averageStars).toBeCloseTo(3, 10);
      expect(data.distribution).toEqual([
        { stars: 1, count: 3 },
        { stars: 2, count: 2 },
        { stars: 3, count: 2 },
        { stars: 4, count: 2 },
        { stars: 5, count: 3 },
      ]);
      expect(data.unanswered).toBe(9);
      expect(data.unansweredLowStars).toBe(5);
      expect(data.versions).toEqual([
        { versionCode: 1252, count: 4 },
        { versionCode: 1250, count: 4 },
        { versionCode: 1240, count: 4 },
      ]);
      expect(data.languages).toEqual([
        { language: "en", count: 7 },
        { language: "de", count: 5 },
      ]);
      expect(data.oldest).toBe("2026-12-02T00:00:00.000Z");
      expect(data.newest).toBe("2026-12-13T00:00:00.000Z");
      expect(textOf(result)).toContain("3.00 ★");
    } finally {
      await close();
    }
  });
});

describe("release_status", () => {
  it("renders a table per track with rollout percentages", async () => {
    const { client, close } = await harness();
    try {
      const result = await callTool(client, "release_status", { app: "com.example.app" });
      expect(result.isError).toBeFalsy();
      const data = result.structuredContent as ReleasesData;
      expect(data.tracks.map((track) => track.track)).toEqual(["production", "internal"]);
      expect(data.tracks[0]?.releases.map((release) => release.status)).toEqual([
        "inProgress",
        "completed",
      ]);
      const text = textOf(result);
      expect(text).toContain("## production");
      expect(text).toContain("## internal");
      expect(text).toContain("20%");
      expect(text).toContain("100%");
      expect(text).toContain("| 1.25.2 | inProgress | 1252 | 20% | 1 |");
    } finally {
      await close();
    }
  });
});

describe("write tools", () => {
  it("refuse to call Google when writes are disabled", async () => {
    const { client, fixtureClient, close } = await harness();
    try {
      const reply = await callTool(client, "review_reply", {
        app: "com.example.app",
        reviewId: "review-1",
        text: "Thanks!",
      });
      expect(reply.isError).toBe(true);
      expect(textOf(reply)).toBe(
        "Write actions are disabled. Turn on 'Enable write actions' in the plugin settings.",
      );

      const rollout = await callTool(client, "rollout_update", {
        app: "com.example.app",
        action: "halt",
      });
      expect(rollout.isError).toBe(true);
      expect(textOf(rollout)).toBe(
        "Write actions are disabled. Turn on 'Enable write actions' in the plugin settings.",
      );
      expect(fixtureClient.calls).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("posts a review reply when writes are enabled", async () => {
    const { client, fixtureClient, close } = await harness({ PCI_ENABLE_WRITES: "true" });
    try {
      const result = await callTool(client, "review_reply", {
        app: "com.example.app",
        reviewId: "review-1",
        text: "Thanks for the feedback!",
      });
      expect(result.isError).toBeFalsy();
      const data = result.structuredContent as {
        app: string;
        reviewId: string;
        text: string;
        lastModified: string | null;
      };
      expect(data).toEqual({
        app: "com.example.app",
        reviewId: "review-1",
        text: "Thanks for the feedback!",
        lastModified: "2026-12-14T00:00:00.000Z",
      });
      expect(textOf(result)).toContain("Reply posted to review review-1");
      expect(fixtureClient.calls[0]?.body).toEqual({
        replyText: "Thanks for the feedback!",
      });
    } finally {
      await close();
    }
  });

  it("rejects a review reply over 350 characters", async () => {
    const { client, fixtureClient, close } = await harness({ PCI_ENABLE_WRITES: "true" });
    try {
      const result = await callTool(client, "review_reply", {
        app: "com.example.app",
        reviewId: "review-1",
        text: "x".repeat(351),
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("350");
      expect(fixtureClient.calls).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("changes a rollout when writes are enabled", async () => {
    const { client, close } = await harness({ PCI_ENABLE_WRITES: "true" });
    try {
      const result = await callTool(client, "rollout_update", {
        app: "com.example.app",
        action: "set_fraction",
        fraction: 0.5,
      });
      expect(result.isError).toBeFalsy();
      const data = result.structuredContent as RolloutData;
      expect(data.before.userFraction).toBe(0.2);
      expect(data.after.userFraction).toBe(0.5);
      const text = textOf(result);
      expect(text).toContain("| Before | inProgress | 20% | 1252 |");
      expect(text).toContain("| After | inProgress | 50% | 1252 |");
    } finally {
      await close();
    }
  });
});

describe("release watch", () => {
  it("writes watch.json with mode 0600 and only the key path", async () => {
    const keyDir = mkdtempSync(path.join(tmpdir(), "pci-key-"));
    const keyFile = path.join(keyDir, "service-account.json");
    writeFileSync(keyFile, '{"private_key":"SECRET-PRIVATE-KEY-CONTENT"}');
    const { client, dataDir, close } = await harness({ PCI_KEY_FILE: keyFile });
    try {
      const result = await callTool(client, "release_watch_set", {
        app: "com.example.app",
        versionCode: 1252,
        previousVersionCode: 1250,
      });
      expect(result.isError).toBeFalsy();

      const file = path.join(dataDir, "watch.json");
      const raw = readFileSync(file, "utf8");
      expect(raw).not.toContain("SECRET-PRIVATE-KEY-CONTENT");
      expect(raw).not.toContain("private_key");
      expect(JSON.parse(raw)).toEqual({
        app: "com.example.app",
        versionCode: 1252,
        previousVersionCode: 1250,
        keyFile,
        startedAt: "2026-12-14T12:00:00.000Z",
      });
      expect(statSync(file).mode & 0o777).toBe(0o600);

      const cleared = await callTool(client, "release_watch_clear", {});
      expect(cleared.isError).toBeFalsy();
      expect(existsSync(file)).toBe(false);
    } finally {
      await close();
      rmSync(keyDir, { recursive: true, force: true });
    }
  });
});

describe("tool schemas", () => {
  it("describes every input property and every tool", async () => {
    const { client, close } = await harness();
    try {
      const listing = await client.listTools();
      for (const tool of listing.tools) {
        expect(tool.description?.trim(), tool.name).toBeTruthy();
        const schema = tool.inputSchema as {
          properties?: Record<string, { description?: string }>;
        };
        for (const [name, property] of Object.entries(schema.properties ?? {})) {
          expect(property.description?.trim(), `${tool.name}.${name}`).toBeTruthy();
        }
      }
    } finally {
      await close();
    }
  });
});
