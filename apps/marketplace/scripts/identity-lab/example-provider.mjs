/** A visibly synthetic authorisation service. No credential fields, real
 * provider client, real users, service endpoints or persistent signing key. */
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import {
  clientId,
  digest,
  ephemeral,
  equal,
  invalid,
  issuer,
  metadata,
  random,
  redirectUri,
  single,
  tokenShape,
} from "./sign-in.mjs";

export async function exampleIssuer(now = Date.now) {
  const approvals = ephemeral(now),
    codes = ephemeral(now);
  let privateKey, publicKey, kid;
  async function rotate() {
    ({ privateKey, publicKey } = await generateKeyPair("RS256", { modulusLength: 2048 }));
    kid = random();
  }
  await rotate();
  return {
    rotate,
    async jwks() {
      return { keys: [{ ...(await exportJWK(publicKey)), kid, alg: "RS256", use: "sig" }] };
    },
    request(authorization) {
      const url = new URL(authorization);
      const q = url.searchParams;
      if (
        url.origin + url.pathname !== metadata.authorization_endpoint ||
        url.hash ||
        url.username ||
        url.password ||
        q.size !== 9 ||
        !["nl", "de", "fr", "ar", "en"].includes(single(q, "ui_locales")) ||
        single(q, "client_id") !== clientId ||
        single(q, "redirect_uri") !== redirectUri ||
        single(q, "response_type") !== "code" ||
        single(q, "scope") !== "openid" ||
        single(q, "code_challenge_method") !== "S256"
      )
        invalid();
      const challenge = single(q, "code_challenge"),
        state = single(q, "state"),
        nonce = single(q, "nonce");
      if (![challenge, state, nonce].every(tokenShape)) invalid();
      const ticket = random();
      approvals.add(ticket, { challenge, state, nonce }, 240000);
      return ticket;
    },
    decide(ticket, choice) {
      const item = approvals.take(ticket);
      if (!item || !["decline", "one", "two"].includes(choice)) invalid();
      const callback = new URL(redirectUri);
      callback.searchParams.set("state", item.state);
      callback.searchParams.set("iss", issuer);
      if (choice === "decline") callback.searchParams.set("error", "access_denied");
      else {
        const code = random();
        codes.add(code, { ...item, subject: "sample-profile-" + choice }, 60000);
        callback.searchParams.set("code", code);
      }
      return callback.href;
    },
    async exchange(form) {
      const claim = codes.take(single(form, "code"));
      if (
        !claim ||
        form.size !== 5 ||
        single(form, "grant_type") !== "authorization_code" ||
        single(form, "client_id") !== clientId ||
        single(form, "redirect_uri") !== redirectUri ||
        !tokenShape(single(form, "code_verifier")) ||
        !equal(digest(single(form, "code_verifier")), claim.challenge)
      )
        invalid();
      const time = Math.floor(now() / 1000);
      const id_token = await new SignJWT({ nonce: claim.nonce })
        .setProtectedHeader({ alg: "RS256", kid, typ: "JWT" })
        .setIssuer(issuer)
        .setSubject(claim.subject)
        .setAudience(clientId)
        .setIssuedAt(time)
        .setExpirationTime(time + 180)
        .sign(privateKey);
      return { id_token };
    },
  };
}
