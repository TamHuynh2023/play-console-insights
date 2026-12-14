import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { AuthedClient, FixtureClient, PlayApiError, createClient } from "../src/http.js";

const fixturesDir = fileURLToPath(new URL("./fixtures", import.meta.url));

describe("FixtureClient", () => {
  it("maps a POST with a colon to a double-underscore fixture file", async () => {
    const client = new FixtureClient(fixturesDir);
    const response = await client.request<{ rows: unknown[] }>({
      method: "POST",
      url: "https://playdeveloperreporting.googleapis.com/v1beta1/apps/com.example.app/crashRateMetricSet:query",
      body: { ignored: true },
    });
    expect(response.rows).toHaveLength(57);
    expect(client.calls).toHaveLength(1);
    expect(client.calls[0]?.method).toBe("POST");
  });

  it("maps a GET to a fixture file and ignores the query", async () => {
    const client = new FixtureClient(fixturesDir);
    const response = await client.request<{ apps: Array<{ packageName: string }> }>({
      method: "GET",
      url: "https://playdeveloperreporting.googleapis.com/v1beta1/apps:search",
      query: { pageToken: "ignored" },
    });
    expect(response.apps[0]?.packageName).toBe("com.example.app");
  });

  it("throws PlayApiError 404 when the fixture is missing", async () => {
    const client = new FixtureClient(fixturesDir);
    await expect(
      client.request({
        method: "GET",
        url: "https://playdeveloperreporting.googleapis.com/v1beta1/apps/com.example.app/unknownMetricSet",
      }),
    ).rejects.toBeInstanceOf(PlayApiError);
    await expect(
      client.request({
        method: "GET",
        url: "https://playdeveloperreporting.googleapis.com/v1beta1/apps/com.example.app/unknownMetricSet",
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("createClient", () => {
  const serviceAccountKey = JSON.stringify({
    type: "service_account",
    client_email: "svc@example.test",
    private_key: "not-a-real-private-key",
  });

  it("prefers fixtures, then a service account key, then gives a 401 hint", async () => {
    const fromFixtures = createClient(loadConfig({ PCI_FIXTURES: fixturesDir }));
    expect(fromFixtures).toBeInstanceOf(FixtureClient);

    const fromKey = createClient(
      loadConfig({ CLAUDE_PLUGIN_OPTION_SERVICE_ACCOUNT_KEY: serviceAccountKey }),
    );
    expect(fromKey).toBeInstanceOf(AuthedClient);

    const unconfigured = createClient(loadConfig({}));
    await expect(
      unconfigured.request({ method: "GET", url: "https://example.test/" }),
    ).rejects.toMatchObject({
      status: 401,
      hint: "No service account key configured. Run /play-console-insights:setup.",
    });
  });

  it("throws the parse error from every call when the key content is invalid", async () => {
    const invalid = createClient(
      loadConfig({ CLAUDE_PLUGIN_OPTION_SERVICE_ACCOUNT_KEY: "bm90IGEga2V5" }),
    );
    const request = { method: "GET" as const, url: "https://example.test/" };
    await expect(invalid.request(request)).rejects.toMatchObject({
      status: 401,
      message: "The service account key in the plugin settings isn't valid JSON key content.",
      hint: "The service account key is invalid or revoked. Run /play-console-insights:setup.",
    });
    await expect(invalid.requestBytes(request)).rejects.toMatchObject({ status: 401 });
  });
});
