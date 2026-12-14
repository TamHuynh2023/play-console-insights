import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  parseServiceAccountKey,
  ServiceAccountTokenSource,
  type ServiceAccountKey,
} from "./auth.js";
import type { Config } from "./config.js";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type GoogleRequest = {
  method: HttpMethod;
  url: string;
  query?: Record<string, string | number | undefined>;
  body?: unknown;
};

export interface GoogleClient {
  request<T>(req: GoogleRequest): Promise<T>;
  requestBytes(req: GoogleRequest): Promise<Uint8Array>;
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

export function hintForStatus(status: number): string {
  switch (status) {
    case 401:
      return "The service account key is invalid or revoked. Run /play-console-insights:setup.";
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
  private readonly tokens: ServiceAccountTokenSource;

  constructor(key: ServiceAccountKey) {
    this.tokens = new ServiceAccountTokenSource(key, [
      "https://www.googleapis.com/auth/playdeveloperreporting",
      "https://www.googleapis.com/auth/androidpublisher",
      "https://www.googleapis.com/auth/devstorage.read_only",
    ]);
  }

  private async accessToken(): Promise<string> {
    try {
      return await this.tokens.getToken();
    } catch (error) {
      if (error instanceof PlayApiError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : "Could not obtain an access token.";
      throw new PlayApiError(401, message, hintForStatus(401));
    }
  }

  async request<T>(req: GoogleRequest): Promise<T> {
    const url = buildUrl(req.url, req.query);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const token = await this.accessToken();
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

  async requestBytes(req: GoogleRequest): Promise<Uint8Array> {
    const url = buildUrl(req.url, req.query);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const token = await this.accessToken();
      const response = await fetch(url, {
        method: req.method,
        headers: { authorization: `Bearer ${token}` },
      });

      if ((response.status === 429 || response.status >= 500) && attempt === 0) {
        await delay(1000);
        continue;
      }

      if (!response.ok) {
        throw await buildApiError(response);
      }

      return new Uint8Array(await response.arrayBuffer());
    }

    throw new PlayApiError(500, "Google Play API request failed after a retry.", hintForStatus(500));
  }
}

function hasErrnoCode(error: unknown, code: string): boolean {
  return isRecord(error) && error.code === code;
}

function jsonFixturePath(dir: string, method: string, url: URL): string {
  const relativePath = `${url.pathname.replace(/^\//, "")}.${method}.json`.replace(/:/g, "__");
  return path.join(dir, url.hostname, relativePath);
}

function listingFixturePath(dir: string, url: URL, prefix: string): string | null {
  const match = /^\/storage\/v1\/b\/([^/]+)\/o$/.exec(url.pathname);
  if (match === null || match[1] === undefined) {
    return null;
  }
  const bucket = decodeURIComponent(match[1]);
  const segments = prefix.split("/").filter((segment) => segment !== "");
  return path.join(dir, url.hostname, bucket, ...segments, "_listing.json");
}

function downloadFixturePath(dir: string, url: URL): string | null {
  if (url.hostname !== "storage.googleapis.com") {
    return null;
  }
  const match = /^\/storage\/v1\/b\/([^/]+)\/o\/(.+)$/.exec(url.pathname);
  if (match === null || match[1] === undefined || match[2] === undefined) {
    return null;
  }
  const bucket = decodeURIComponent(match[1]);
  const objectName = decodeURIComponent(match[2]);
  return path.join(dir, url.hostname, bucket, ...objectName.split("/"));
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
    const candidates = [jsonFixturePath(this.dir, req.method, url)];
    const prefix = req.query?.prefix;
    if (typeof prefix === "string") {
      const listing = listingFixturePath(this.dir, url, prefix);
      if (listing !== null) {
        candidates.push(listing);
      }
    }

    for (const file of candidates) {
      try {
        return JSON.parse(await readFile(file, "utf8")) as T;
      } catch (error) {
        if (!hasErrnoCode(error, "ENOENT")) {
          throw error;
        }
      }
    }
    if (req.method === "DELETE") {
      return undefined as T;
    }
    throw new PlayApiError(
      404,
      `Fixture not found for ${req.method} ${req.url}.`,
      hintForStatus(404),
    );
  }

  async requestBytes(req: GoogleRequest): Promise<Uint8Array> {
    this.calls.push(req);
    const url = new URL(req.url);
    const file = downloadFixturePath(this.dir, url);
    if (file === null) {
      throw new PlayApiError(
        404,
        `Fixture not found for ${req.method} ${req.url}.`,
        hintForStatus(404),
      );
    }
    try {
      return new Uint8Array(await readFile(file));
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

  async requestBytes(_req: GoogleRequest): Promise<Uint8Array> {
    throw new PlayApiError(
      401,
      "No service account key configured.",
      "No service account key configured. Run /play-console-insights:setup.",
    );
  }
}

class FailingClient implements GoogleClient {
  private readonly error: PlayApiError;

  constructor(error: PlayApiError) {
    this.error = error;
  }

  async request<T>(_req: GoogleRequest): Promise<T> {
    throw this.error;
  }

  async requestBytes(_req: GoogleRequest): Promise<Uint8Array> {
    throw this.error;
  }
}

export function createClient(config: Config): GoogleClient {
  if (config.fixturesDir !== null) {
    return new FixtureClient(config.fixturesDir);
  }
  if (config.serviceAccountKey !== null) {
    try {
      return new AuthedClient(parseServiceAccountKey(config.serviceAccountKey));
    } catch (error) {
      if (error instanceof PlayApiError) {
        return new FailingClient(error);
      }
      throw error;
    }
  }
  return new UnconfiguredClient();
}
