import { readFile } from "node:fs/promises";
import path from "node:path";
import { GoogleAuth } from "google-auth-library";
import type { Config } from "./config.js";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH";

export type GoogleRequest = {
  method: HttpMethod;
  url: string;
  query?: Record<string, string | number | undefined>;
  body?: unknown;
};

export interface GoogleClient {
  request<T>(req: GoogleRequest): Promise<T>;
}

export class PlayApiError extends Error {
  readonly status: number;
  readonly hint: string;

  constructor(status: number, message: string, hint: string) {
    super(message);
    this.name = "PlayApiError";
    this.status = status;
    this.hint = hint;
  }
}

function hintForStatus(status: number): string {
  switch (status) {
    case 401:
      return "The key file is invalid or revoked. Run /play-console-insights:setup.";
    case 403:
      return "This service account has no access to the app in Play Console (Users and permissions), or the API is not enabled in the Google Cloud project.";
    case 404:
      return "Unknown package name, or the app has no data for this metric yet.";
    default:
      return "Google Play API error.";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function buildApiError(response: Response): Promise<PlayApiError> {
  let message = `Google Play API request failed with HTTP ${response.status}.`;
  try {
    const payload: unknown = await response.json();
    if (isRecord(payload) && isRecord(payload.error) && typeof payload.error.message === "string") {
      message = payload.error.message;
    }
  } catch {
    message = `Google Play API request failed with HTTP ${response.status}.`;
  }
  return new PlayApiError(response.status, message, hintForStatus(response.status));
}

function buildUrl(url: string, query: GoogleRequest["query"]): string {
  if (query === undefined) {
    return url;
  }
  const parsed = new URL(url);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      parsed.searchParams.set(key, String(value));
    }
  }
  return parsed.toString();
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export class AuthedClient implements GoogleClient {
  private readonly auth: GoogleAuth;

  constructor(keyFile: string) {
    this.auth = new GoogleAuth({
      keyFile,
      scopes: [
        "https://www.googleapis.com/auth/playdeveloperreporting",
        "https://www.googleapis.com/auth/androidpublisher",
      ],
    });
  }

  async request<T>(req: GoogleRequest): Promise<T> {
    const url = buildUrl(req.url, req.query);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let token: string | null | undefined;
      try {
        token = await this.auth.getAccessToken();
      } catch (error) {
        const message = error instanceof Error ? error.message : "Could not obtain an access token.";
        throw new PlayApiError(401, message, hintForStatus(401));
      }

      if (token === null || token === undefined || token === "") {
        throw new PlayApiError(401, "Could not obtain an access token.", hintForStatus(401));
      }

      const headers: Record<string, string> = { authorization: `Bearer ${token}` };
      if (req.body !== undefined) {
        headers["content-type"] = "application/json";
      }

      const response = await fetch(url, {
        method: req.method,
        headers,
        body: req.body === undefined ? undefined : JSON.stringify(req.body),
      });

      if ((response.status === 429 || response.status >= 500) && attempt === 0) {
        await delay(1000);
        continue;
      }

      if (!response.ok) {
        throw await buildApiError(response);
      }

      if (response.status === 204) {
        return undefined as T;
      }

      return (await response.json()) as T;
    }

    throw new PlayApiError(500, "Google Play API request failed after a retry.", hintForStatus(500));
  }
}

function hasErrnoCode(error: unknown, code: string): boolean {
  return isRecord(error) && error.code === code;
}

export class FixtureClient implements GoogleClient {
  readonly calls: GoogleRequest[] = [];
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  async request<T>(req: GoogleRequest): Promise<T> {
    this.calls.push(req);
    const url = new URL(req.url);
    const relativePath = `${url.pathname.replace(/^\//, "")}.${req.method}.json`.replace(/:/g, "__");
    const file = path.join(this.dir, url.hostname, relativePath);
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if (hasErrnoCode(error, "ENOENT")) {
        throw new PlayApiError(
          404,
          `Fixture not found for ${req.method} ${req.url}.`,
          hintForStatus(404),
        );
      }
      throw error;
    }
    return JSON.parse(text) as T;
  }
}

class UnconfiguredClient implements GoogleClient {
  async request<T>(_req: GoogleRequest): Promise<T> {
    throw new PlayApiError(
      401,
      "No service account key configured.",
      "No service account key configured. Run /play-console-insights:setup.",
    );
  }
}

export function createClient(config: Config): GoogleClient {
  if (config.fixturesDir !== null) {
    return new FixtureClient(config.fixturesDir);
  }
  if (config.keyFile !== null) {
    return new AuthedClient(config.keyFile);
  }
  return new UnconfiguredClient();
}
