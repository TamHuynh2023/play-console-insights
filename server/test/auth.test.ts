import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  parseServiceAccountKey,
  ServiceAccountTokenSource,
  type ServiceAccountKey,
} from "../src/auth.js";
import { PlayApiError } from "../src/http.js";

const SETUP_HINT =
  "The service account key is invalid or revoked. Run /play-console-insights:setup.";
const INVALID_KEY_MESSAGE =
  "The service account key in the plugin settings isn't valid JSON key content.";

type JwtClaims = {
  iss: string;
  scope: string;
  aud: string;
  iat: number;
  exp: number;
};

type FetchCall = {
  url: string;
  init: RequestInit;
};

type TokenHandler = (call: FetchCall) => Response | Promise<Response>;

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const publicPem = publicKey.export({ type: "spki", format: "pem" }).toString();

function serviceAccount(tokenUri?: string): ServiceAccountKey {
  const key: ServiceAccountKey = {
    type: "service_account",
    client_email: "svc@example.test",
    private_key: privatePem,
  };
  if (tokenUri !== undefined) {
    key.token_uri = tokenUri;
  }
  return key;
}

function keyText(tokenUri?: string): string {
  return JSON.stringify(serviceAccount(tokenUri));
}

function captureError(fn: () => unknown): unknown {
  try {
    fn();
    return null;
  } catch (error) {
    return error;
  }
}

function fakeFetch(handler: TokenHandler): { fetchImpl: typeof fetch; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const call = { url, init: init ?? {} };
    calls.push(call);
    return handler(call);
  };
  return { fetchImpl, calls };
}

function tokenResponse(token: string, expiresIn = 3600): Response {
  return new Response(
    JSON.stringify({ access_token: token, expires_in: expiresIn, token_type: "Bearer" }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function decodeAssertion(assertion: string): { header: unknown; claims: JwtClaims } {
  const [headerPart, claimsPart, signaturePart] = assertion.split(".");
  expect(headerPart).toBeDefined();
  expect(claimsPart).toBeDefined();
  expect(signaturePart).toBeDefined();
  const verifier = createVerify("RSA-SHA256");
  verifier.update(`${headerPart}.${claimsPart}`);
  verifier.end();
  const valid = verifier.verify(
    publicPem,
    Buffer.from(signaturePart ?? "", "base64url"),
  );
  expect(valid).toBe(true);
  return {
    header: JSON.parse(Buffer.from(headerPart ?? "", "base64url").toString("utf8")) as unknown,
    claims: JSON.parse(
      Buffer.from(claimsPart ?? "", "base64url").toString("utf8"),
    ) as JwtClaims,
  };
}

describe("parseServiceAccountKey", () => {
  it("parses JSON key content and base64 key content", () => {
    const text = keyText("https://oauth.example.test/token");
    const expected = serviceAccount("https://oauth.example.test/token");
    expect(parseServiceAccountKey(text)).toEqual(expected);
    expect(parseServiceAccountKey(Buffer.from(text, "utf8").toString("base64"))).toEqual(
      expected,
    );
  });

  it("trims surrounding whitespace", () => {
    expect(parseServiceAccountKey(`\n  ${keyText()}  \n`).client_email).toBe(
      "svc@example.test",
    );
  });

  it("rejects malformed key content without echoing it", () => {
    const marker = "private-key-material-should-not-leak";
    const error = captureError(() => parseServiceAccountKey(`{"private_key": "${marker}"`));
    expect(error).toBeInstanceOf(PlayApiError);
    expect(error).toMatchObject({
      status: 401,
      message: INVALID_KEY_MESSAGE,
      hint: SETUP_HINT,
    });
    expect((error as PlayApiError).message).not.toContain(marker);
  });

  it("rejects a key with the wrong type or missing fields", () => {
    const wrongType = JSON.stringify({
      type: "authorized_user",
      client_email: "svc@example.test",
      private_key: privatePem,
    });
    expect(() => parseServiceAccountKey(wrongType)).toThrow(PlayApiError);
    expect(() =>
      parseServiceAccountKey(
        JSON.stringify({ client_email: "svc@example.test", private_key: privatePem }),
      ),
    ).toThrow(PlayApiError);
    expect(() =>
      parseServiceAccountKey(
        JSON.stringify({ type: "service_account", client_email: "svc@example.test" }),
      ),
    ).toThrow(PlayApiError);
    expect(() => parseServiceAccountKey("bm90IGpzb24=")).toThrow(PlayApiError);
  });
});

describe("ServiceAccountTokenSource", () => {
  it("signs a service-account JWT and caches the token for two calls", async () => {
    const nowMs = Date.UTC(2026, 11, 14, 12, 0, 0);
    const { fetchImpl, calls } = fakeFetch((call) => {
      expect(call.url).toBe("https://oauth.example.test/token");
      expect(call.init.method).toBe("POST");
      expect(new Headers(call.init.headers).get("content-type")).toBe(
        "application/x-www-form-urlencoded",
      );
      const body = new URLSearchParams(String(call.init.body));
      expect(body.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
      const { header, claims } = decodeAssertion(body.get("assertion") ?? "");
      expect(header).toEqual({ alg: "RS256", typ: "JWT" });
      expect(claims.iss).toBe("svc@example.test");
      expect(claims.scope).toBe("scope-one scope-two");
      expect(claims.aud).toBe("https://oauth.example.test/token");
      expect(claims.iat).toBe(Math.floor(nowMs / 1000));
      expect(claims.exp).toBe(Math.floor(nowMs / 1000) + 3600);
      return tokenResponse("token-one");
    });

    const source = new ServiceAccountTokenSource(
      serviceAccount("https://oauth.example.test/token"),
      ["scope-one", "scope-two"],
      fetchImpl,
      () => nowMs,
    );

    await expect(source.getToken()).resolves.toBe("token-one");
    await expect(source.getToken()).resolves.toBe("token-one");
    expect(calls).toHaveLength(1);
  });

  it("shares one in-flight token request between concurrent callers", async () => {
    let release = (): void => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { fetchImpl, calls } = fakeFetch(async () => {
      await gate;
      return tokenResponse("token-one");
    });
    const source = new ServiceAccountTokenSource(serviceAccount(), ["scope"], fetchImpl, () => 0);

    const first = source.getToken();
    const second = source.getToken();
    release();
    await expect(Promise.all([first, second])).resolves.toEqual(["token-one", "token-one"]);
    expect(calls).toHaveLength(1);
  });

  it("refreshes the token 60 seconds before it expires", async () => {
    let clock = Date.UTC(2026, 11, 14, 12, 0, 0);
    let issued = 0;
    const { fetchImpl, calls } = fakeFetch(() => {
      issued += 1;
      return tokenResponse(`token-${issued}`);
    });
    const source = new ServiceAccountTokenSource(serviceAccount(), ["scope"], fetchImpl, () => clock);

    await expect(source.getToken()).resolves.toBe("token-1");
    clock += 3600_000 - 60_000 - 1;
    await expect(source.getToken()).resolves.toBe("token-1");
    expect(calls).toHaveLength(1);

    clock += 1;
    await expect(source.getToken()).resolves.toBe("token-2");
    expect(calls).toHaveLength(2);
  });

  it("maps an invalid_grant token error to a 401 setup error", async () => {
    const { fetchImpl } = fakeFetch(
      () =>
        new Response(
          JSON.stringify({
            error: "invalid_grant",
            error_description: "Invalid JWT Signature.",
          }),
          { status: 400, headers: { "content-type": "application/json" } },
        ),
    );
    const source = new ServiceAccountTokenSource(serviceAccount(), ["scope"], fetchImpl, () => 0);

    await expect(source.getToken()).rejects.toMatchObject({
      status: 401,
      message: "Invalid JWT Signature.",
      hint: SETUP_HINT,
    });
  });
});
