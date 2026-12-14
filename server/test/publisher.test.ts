import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FixtureClient, type GoogleClient, type GoogleRequest } from "../src/http.js";
import {
  getTracks,
  listReviews,
  replyToReview,
  updateRollout,
} from "../src/publisher.js";

const fixturesDir = fileURLToPath(new URL("./fixtures", import.meta.url));

type PutRelease = {
  name?: string;
  status?: string;
  versionCodes?: string[];
  userFraction?: number;
};

type PutBody = {
  track?: string;
  releases: PutRelease[];
};

class PagedClient implements GoogleClient {
  readonly calls: GoogleRequest[] = [];
  private readonly pages: unknown[];

  constructor(pages: unknown[]) {
    this.pages = [...pages];
  }

  async request<T>(req: GoogleRequest): Promise<T> {
    this.calls.push(req);
    return this.pages.shift() as T;
  }

  async requestBytes(_req: GoogleRequest): Promise<Uint8Array> {
    return new Uint8Array();
  }
}

function putBody(client: FixtureClient): PutBody {
  const call = client.calls.find((entry) => entry.method === "PUT");
  expect(call).toBeDefined();
  return call?.body as PutBody;
}

function activeRelease(body: PutBody): PutRelease | undefined {
  return body.releases.find((release) => release.versionCodes?.includes("1252"));
}

describe("listReviews", () => {
  it("maps reviews and passes translationLanguage and page size", async () => {
    const client = new FixtureClient(fixturesDir);
    const reviews = await listReviews(client, "com.example.app", {
      translationLanguage: "en",
    });
    expect(reviews).toHaveLength(12);
    expect(reviews[0]).toEqual({
      id: "review-1",
      author: "Alice",
      stars: 5,
      text: "Fast, clean and exactly what I needed. The new update is great.",
      language: "en",
      versionCode: 1252,
      versionName: "1.25.2",
      device: "Pixel 8",
      androidSdk: 35,
      lastModified: "2026-12-02T00:00:00.000Z",
      thumbsUp: 4,
      reply: {
        text: "Thanks for the kind words, Alice!",
        lastModified: "2026-12-04T00:00:00.000Z",
      },
    });
    expect(reviews.filter((review) => review.reply !== null)).toHaveLength(3);
    expect(client.calls).toHaveLength(1);
    expect(client.calls[0]?.method).toBe("GET");
    expect(client.calls[0]?.url).toBe(
      "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.example.app/reviews",
    );
    expect(client.calls[0]?.query).toMatchObject({
      maxResults: 100,
      translationLanguage: "en",
    });
  });

  it("follows nextPageToken up to maxPages", async () => {
    const client = new PagedClient([
      {
        reviews: [{ reviewId: "r1", authorName: "A", comments: [] }],
        tokenPagination: { nextPageToken: "next-1" },
      },
      {
        reviews: [{ reviewId: "r2", authorName: "B", comments: [] }],
        tokenPagination: { nextPageToken: "next-2" },
      },
      { reviews: [{ reviewId: "r3", authorName: "C", comments: [] }] },
    ]);
    const reviews = await listReviews(client, "com.example.app", { maxPages: 2 });
    expect(reviews.map((review) => review.id)).toEqual(["r1", "r2"]);
    expect(client.calls).toHaveLength(2);
    expect(client.calls[0]?.query?.token).toBeUndefined();
    expect(client.calls[1]?.query?.token).toBe("next-1");
  });
});

describe("replyToReview", () => {
  it("posts the reply text and returns the applied reply", async () => {
    const client = new FixtureClient(fixturesDir);
    const posted = await replyToReview(
      client,
      "com.example.app",
      "review-1",
      "Thanks for the feedback!",
    );
    expect(posted).toEqual({
      reviewId: "review-1",
      text: "Thanks for the feedback!",
      lastModified: "2026-12-14T00:00:00.000Z",
    });
    expect(client.calls[0]?.method).toBe("POST");
    expect(client.calls[0]?.url).toContain("/reviews/review-1:reply");
    expect(client.calls[0]?.body).toEqual({ replyText: "Thanks for the feedback!" });
  });

  it("rejects text over 350 characters before calling Google", async () => {
    const client = new FixtureClient(fixturesDir);
    await expect(
      replyToReview(client, "com.example.app", "review-1", "x".repeat(351)),
    ).rejects.toThrow("350");
    expect(client.calls).toHaveLength(0);
  });
});

describe("getTracks", () => {
  it("maps tracks, releases, rollout fractions and release notes", async () => {
    const client = new FixtureClient(fixturesDir);
    const tracks = await getTracks(client, "com.example.app");
    expect(tracks).toEqual([
      {
        track: "production",
        releases: [
          {
            name: "1.25.2",
            status: "inProgress",
            versionCodes: ["1252"],
            userFraction: 0.2,
            releaseNotes: [
              { language: "en-US", text: "Faster search and a refreshed dark mode." },
            ],
          },
          {
            name: "1.25.0",
            status: "completed",
            versionCodes: ["1250"],
            userFraction: null,
            releaseNotes: [
              { language: "en-US", text: "New notification settings." },
              { language: "de-DE", text: "Neue Benachrichtigungseinstellungen." },
            ],
          },
        ],
      },
      {
        track: "internal",
        releases: [
          {
            name: "1.25.2-internal",
            status: "completed",
            versionCodes: ["1252"],
            userFraction: null,
            releaseNotes: [],
          },
        ],
      },
    ]);
    expect(client.calls.map((call) => call.method)).toEqual(["POST", "GET", "DELETE"]);
  });
});

describe("updateRollout", () => {
  it("sets a new fraction and keeps the other releases unchanged", async () => {
    const client = new FixtureClient(fixturesDir);
    const change = await updateRollout(client, "com.example.app", {
      action: "set_fraction",
      fraction: 0.5,
    });
    const body = putBody(client);
    expect(body.track).toBe("production");
    expect(activeRelease(body)).toMatchObject({ status: "inProgress", userFraction: 0.5 });
    const completed = body.releases.find((release) => release.versionCodes?.includes("1250"));
    expect(completed?.status).toBe("completed");
    expect(completed?.userFraction).toBeUndefined();
    expect(change.before).toEqual({
      status: "inProgress",
      userFraction: 0.2,
      versionCodes: ["1252"],
    });
    expect(change.after).toEqual({
      status: "inProgress",
      userFraction: 0.5,
      versionCodes: ["1252"],
    });
    expect(
      client.calls.some(
        (call) => call.method === "POST" && call.url.endsWith("/edits/edit-1:commit"),
      ),
    ).toBe(true);
  });

  it("halts an in-progress release", async () => {
    const client = new FixtureClient(fixturesDir);
    const change = await updateRollout(client, "com.example.app", { action: "halt" });
    expect(activeRelease(putBody(client))).toMatchObject({
      status: "halted",
      userFraction: 0.2,
    });
    expect(change.after).toEqual({
      status: "halted",
      userFraction: 0.2,
      versionCodes: ["1252"],
    });
  });

  it("resumes a halted release with its fraction", async () => {
    const client = new FixtureClient(fixturesDir);
    const change = await updateRollout(client, "com.example.halted", { action: "resume" });
    expect(activeRelease(putBody(client))).toMatchObject({
      status: "inProgress",
      userFraction: 0.2,
    });
    expect(change.before.status).toBe("halted");
    expect(change.after).toEqual({
      status: "inProgress",
      userFraction: 0.2,
      versionCodes: ["1252"],
    });
  });

  it("completes a release and removes userFraction", async () => {
    const client = new FixtureClient(fixturesDir);
    const change = await updateRollout(client, "com.example.app", { action: "complete" });
    const release = activeRelease(putBody(client));
    expect(release?.status).toBe("completed");
    expect(release?.userFraction).toBeUndefined();
    expect(change.after).toEqual({
      status: "completed",
      userFraction: null,
      versionCodes: ["1252"],
    });
  });

  it("deletes the edit when the action fails", async () => {
    const client = new FixtureClient(fixturesDir);
    await expect(
      updateRollout(client, "com.example.app", { action: "set_fraction", fraction: 0.1 }),
    ).rejects.toThrow("greater than the current fraction");
    expect(
      client.calls.some(
        (call) => call.method === "DELETE" && call.url.endsWith("/edits/edit-1"),
      ),
    ).toBe(true);
    expect(client.calls.some((call) => call.method === "PUT")).toBe(false);
    expect(client.calls.some((call) => call.url.endsWith(":commit"))).toBe(false);
  });

  it("does not call delete when creating the edit fails", async () => {
    const client = new FixtureClient(fixturesDir);
    await expect(
      updateRollout(client, "com.example.missing", { action: "halt" }),
    ).rejects.toThrow("Fixture not found");
    expect(client.calls.map((call) => call.method)).toEqual(["POST"]);
  });
});
