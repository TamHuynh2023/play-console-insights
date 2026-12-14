import { describe, expect, it } from "vitest";
import { createHarness, textOf } from "./harness.js";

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
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("reviews_list", { app: "com.example.app" });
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
    const { callTool, close } = await createHarness();
    try {
      const unfiltered = await callTool("reviews_list", {
        app: "com.example.app",
        stars: [1, 2, 3],
        unansweredOnly: true,
      });
      expect((unfiltered.structuredContent as ReviewListData).count).toBe(5);

      const filtered = await callTool("reviews_list", {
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
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("reviews_summary", { app: "com.example.app" });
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
    const { callTool, close } = await createHarness();
    try {
      const result = await callTool("release_status", { app: "com.example.app" });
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
    const { callTool, fixtureClient, close } = await createHarness();
    try {
      const reply = await callTool("review_reply", {
        app: "com.example.app",
        reviewId: "review-1",
        text: "Thanks!",
      });
      expect(reply.isError).toBe(true);
      expect(textOf(reply)).toBe(
        "Write actions are disabled. Turn on 'Enable write actions' in the plugin settings.",
      );

      const rollout = await callTool("rollout_update", {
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
    const { callTool, fixtureClient, close } = await createHarness({
      CLAUDE_PLUGIN_OPTION_ENABLE_WRITE_TOOLS: "true",
    });
    try {
      const result = await callTool("review_reply", {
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
    const { callTool, fixtureClient, close } = await createHarness({
      CLAUDE_PLUGIN_OPTION_ENABLE_WRITE_TOOLS: "true",
    });
    try {
      const result = await callTool("review_reply", {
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
    const { callTool, close } = await createHarness({
      CLAUDE_PLUGIN_OPTION_ENABLE_WRITE_TOOLS: "true",
    });
    try {
      const result = await callTool("rollout_update", {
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

describe("tool schemas", () => {
  it("describes every input property and every tool", async () => {
    const { listTools, close } = await createHarness();
    try {
      const listing = await listTools();
      for (const tool of listing) {
        expect(tool.description?.trim(), tool.name).toBeTruthy();
        for (const [name, property] of Object.entries(tool.inputSchema.properties ?? {})) {
          expect(property.description?.trim(), `${tool.name}.${name}`).toBeTruthy();
        }
      }
    } finally {
      await close();
    }
  });
});
