/** Identity-only rehearsal. The issuer, client and callback are synthetic,
 * pinned to a single machine. No provider credential or external fallback. */
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { createLocalJWKSet, jwtVerify } from "jose";
export const site = "http://127.0.0.1:4196";
export const issuer = "http://127.0.0.1:4197";
export const prefix = "/borvat-identity";
export const clientId = "borvat-local-pilot";
export const redirectUri = site + prefix + "/callback";
export const metadata = Object.freeze({
  issuer,
  authorization_endpoint: issuer + "/authorize",
  token_endpoint: issuer + "/token",
  jwks_uri: issuer + "/jwks",
});
export const random = () => randomBytes(32).toString("base64url");
export const digest = (value) => createHash("sha256").update(value).digest("base64url");
export const tokenShape = (value) => typeof value === "string" && /^[\w-]{43}$/.test(value);
export const equal = (left, right) =>
  typeof left === "string" &&
  typeof right === "string" &&
  Buffer.byteLength(left) === Buffer.byteLength(right) &&
  timingSafeEqual(Buffer.from(left), Buffer.from(right));
export const invalid = () => {
  throw Error("SIGN_IN_FAILED");
};
export function single(params, key) {
  return params.getAll(key).length === 1 ? params.get(key) : null;
}
export function ephemeral(now = Date.now, max = 256) {
  const entries = new Map();
  function prune() {
    const at = now();
    for (const [key, row] of entries) if (row.expires <= at) entries.delete(key);
  }
  return {
    add(token, value, lifetime) {
      prune();
      if (!tokenShape(token) || entries.size >= max || entries.has(digest(token))) invalid();
      entries.set(digest(token), { value, expires: now() + lifetime });
    },
    read(token) {
      prune();
      return tokenShape(token) ? entries.get(digest(token))?.value : undefined;
    },
    take(token) {
      const current = this.read(token);
      if (current !== undefined) entries.delete(digest(token));
      return current;
    },
    revoke(match) {
      prune();
      for (const [key, row] of entries) if (match(row.value)) entries.delete(key);
    },
  };
}

async function localJSON(url, options = {}) {
  if (
    ![
      issuer + "/.well-known/openid-configuration",
      metadata.token_endpoint,
      metadata.jwks_uri,
    ].includes(url)
  )
    invalid();
  const response = await fetch(url, {
    ...options,
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(3500),
  });
  if (
    !response.ok ||
    !response.body ||
    !/^application\/json\b/i.test(response.headers.get("content-type") ?? "")
  )
    invalid();
  const parts = [];
  let size = 0;
  for await (const part of response.body) {
    if ((size += part.byteLength) > 16384) invalid();
    parts.push(Buffer.from(part));
  }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}

export async function connectLocalIssuer() {
  const found = await localJSON(issuer + "/.well-known/openid-configuration");
  for (const [field, expected] of Object.entries(metadata))
    if (found[field] !== expected) invalid();
  return {
    jwks: () => localJSON(found.jwks_uri),
    exchange: (form) => localJSON(found.token_endpoint, { method: "POST", body: form }),
  };
}

export function signInBroker(provider, now = Date.now) {
  const transactions = ephemeral(now);
  let keys;
  async function resolveKey(header, input) {
    if (
      !header.kid ||
      !/^[-a-zA-Z0-9_]{1,80}$/.test(header.kid) ||
      header.alg !== "RS256" ||
      header.jku ||
      header.jwk ||
      header.x5u
    )
      invalid();
    if (!keys || keys.expires <= now() || !keys.identifiers.has(header.kid)) {
      const value = await provider.jwks();
      if (!Array.isArray(value.keys) || !value.keys.length || value.keys.length > 10) invalid();
      const identifiers = new Set();
      for (const key of value.keys) {
        if (
          key.kty !== "RSA" ||
          !key.kid ||
          identifiers.has(key.kid) ||
          key.d ||
          key.k ||
          (key.use && key.use !== "sig") ||
          (key.alg && key.alg !== "RS256") ||
          typeof key.n !== "string" ||
          Buffer.from(key.n, "base64url").length < 256
        )
          invalid();
        identifiers.add(key.kid);
      }
      keys = { expires: now() + 300000, identifiers, select: createLocalJWKSet(value) };
    }
    return keys.select(header, input);
  }
  return {
    start(browser, language = "nl") {
      if (!tokenShape(browser) || !["nl", "de", "fr", "ar", "en"].includes(language)) invalid();
      transactions.take(browser);
      const state = random(),
        nonce = random(),
        verifier = random();
      const url = new URL(metadata.authorization_endpoint);
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid",
        ui_locales: language,
        state,
        nonce,
        code_challenge: digest(verifier),
        code_challenge_method: "S256",
      }).toString();
      transactions.add(browser, { state, nonce, verifier, created: now() }, 300000);
      return url.href;
    },
    cancel(browser) {
      transactions.take(browser);
    },
    async finish(browser, callback) {
      // Consume before any await, for success, denial, concurrent use and invalid callbacks.
      const tx = transactions.take(browser);
      if (!tx) invalid();
      const url = new URL(callback);
      const params = url.searchParams;
      if (
        url.origin + url.pathname !== redirectUri ||
        url.username ||
        url.password ||
        url.hash ||
        !equal(tx.state, single(params, "state")) ||
        (params.has("iss") && single(params, "iss") !== issuer)
      )
        invalid();
      if (params.has("error")) {
        if (single(params, "error") === "access_denied" && !params.has("code")) return null;
        invalid();
      }
      const code = single(params, "code");
      if (!tokenShape(code)) invalid();
      const token = await provider.exchange(
        new URLSearchParams({
          grant_type: "authorization_code",
          code,
          client_id: clientId,
          redirect_uri: redirectUri,
          code_verifier: tx.verifier,
        }),
      );
      if (typeof token.id_token !== "string" || token.id_token.length > 12000) invalid();
      const { payload } = await jwtVerify(token.id_token, resolveKey, {
        issuer,
        audience: clientId,
        algorithms: ["RS256"],
        requiredClaims: ["iss", "aud", "iat", "exp", "sub", "nonce"],
        clockTolerance: 5,
        currentDate: new Date(now()),
        maxTokenAge: 300,
      });
      if (
        typeof payload.sub !== "string" ||
        !payload.sub.trim() ||
        payload.sub.length > 255 ||
        payload.aud !== clientId ||
        (payload.azp !== undefined && payload.azp !== clientId) ||
        !Number.isSafeInteger(payload.iat) ||
        !Number.isSafeInteger(payload.exp) ||
        payload.exp <= payload.iat ||
        payload.iat * 1000 < tx.created - 5000 ||
        !equal(payload.nonce, tx.nonce) ||
        now() >= tx.created + 300000
      )
        invalid();
      // No raw subject, email, profile, access token or ID token crosses this boundary.
      return digest(JSON.stringify([issuer, clientId, payload.sub]));
    },
  };
}
