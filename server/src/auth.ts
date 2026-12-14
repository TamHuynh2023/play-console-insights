import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { hintForStatus, PlayApiError } from "./http.js";

const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
const JWT_BEARER_GRANT = "urn:ietf:params:oauth:grant-type:jwt-bearer";
const TOKEN_LIFETIME_SECONDS = 3600;
const EXPIRY_MARGIN_MS = 60_000;

const serviceAccountSchema = z.object({
  client_email: z.string().min(1),
  private_key: z.string().min(1),
  token_uri: z.string().min(1).optional(),
});

type ServiceAccount = z.infer<typeof serviceAccountSchema>;

type CachedToken = {
  token: string;
  expiresAt: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stringField(value: unknown, key: string): string | null {
  if (!isRecord(value)) {
    return null;
  }
  const field = value[key];
  return typeof field === "string" && field !== "" ? field : null;
}

function numberField(value: unknown, key: string): number | null {
  if (!isRecord(value)) {
    return null;
  }
  const field = value[key];
  return typeof field === "number" && Number.isFinite(field) ? field : null;
}

function encodeJwtSegment(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function signAssertion(account: ServiceAccount, scopes: string[], issuedAt: number): string {
  const header = encodeJwtSegment(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = encodeJwtSegment(
    JSON.stringify({
      iss: account.client_email,
      scope: scopes.join(" "),
      aud: account.token_uri ?? DEFAULT_TOKEN_URI,
      iat: issuedAt,
      exp: issuedAt + TOKEN_LIFETIME_SECONDS,
    }),
  );
  const signature = createSign("RSA-SHA256")
    .update(`${header}.${claims}`)
    .sign(account.private_key)
    .toString("base64url");
  return `${header}.${claims}.${signature}`;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

export class ServiceAccountTokenSource {
  private readonly keyFile: string;
  private readonly scopes: string[];
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private key: Promise<ServiceAccount> | null = null;
  private cached: CachedToken | null = null;
  private inflight: Promise<string> | null = null;

  constructor(
    keyFile: string,
    scopes: string[],
    fetchImpl: typeof fetch = fetch,
    now: () => number = () => Date.now(),
  ) {
    this.keyFile = keyFile;
    this.scopes = [...scopes];
    this.fetchImpl = fetchImpl;
    this.now = now;
  }

  async getToken(): Promise<string> {
    const cached = this.cached;
    if (cached !== null && this.now() < cached.expiresAt) {
      return cached.token;
    }
    if (this.inflight !== null) {
      return this.inflight;
    }
    const inflight = this.fetchToken();
    this.inflight = inflight;
    try {
      return await inflight;
    } finally {
      if (this.inflight === inflight) {
        this.inflight = null;
      }
    }
  }

  private loadKey(): Promise<ServiceAccount> {
    if (this.key === null) {
      this.key = this.readKey();
    }
    return this.key;
  }

  private async readKey(): Promise<ServiceAccount> {
    let text: string;
    try {
      text = await readFile(this.keyFile, "utf8");
    } catch {
      throw this.invalidKey(`Could not read the service account key file at ${this.keyFile}.`);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      throw this.invalidKey(`The service account key file at ${this.keyFile} is not valid JSON.`);
    }
    const result = serviceAccountSchema.safeParse(parsed);
    if (!result.success) {
      throw this.invalidKey(
        `The service account key file at ${this.keyFile} is missing client_email or private_key.`,
      );
    }
    return result.data;
  }

  private invalidKey(message: string): PlayApiError {
    return new PlayApiError(401, message, hintForStatus(401));
  }

  private async fetchToken(): Promise<string> {
    const account = await this.loadKey();
    const requestedAt = this.now();
    const assertion = signAssertion(account, this.scopes, Math.floor(requestedAt / 1000));
    const tokenUri = account.token_uri ?? DEFAULT_TOKEN_URI;

    let response: Response;
    try {
      response = await this.fetchImpl(tokenUri, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: JWT_BEARER_GRANT,
          assertion,
        }).toString(),
      });
    } catch {
      throw this.invalidKey("Could not reach the Google token endpoint.");
    }

    const payload = await readJson(response);
    const error = stringField(payload, "error");
    const description = stringField(payload, "error_description");
    if (!response.ok || error === "invalid_grant") {
      const message =
        description ?? error ?? `The Google token endpoint failed with HTTP ${response.status}.`;
      if (response.status === 400 || response.status === 401 || error === "invalid_grant") {
        throw this.invalidKey(message);
      }
      throw new PlayApiError(response.status, message, "Google token endpoint error.");
    }

    const accessToken = stringField(payload, "access_token");
    if (accessToken === null) {
      throw this.invalidKey("The Google token endpoint returned no access token.");
    }
    const expiresIn = numberField(payload, "expires_in") ?? TOKEN_LIFETIME_SECONDS;
    this.cached = {
      token: accessToken,
      expiresAt: requestedAt + expiresIn * 1000 - EXPIRY_MARGIN_MS,
    };
    return accessToken;
  }
}
