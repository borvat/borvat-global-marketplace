import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT, exportJWK } from "jose";
import { clientId, issuer, redirectUri, random, digest, signInBroker } from "./sign-in.mjs";
import { exampleIssuer } from "./example-provider.mjs";
import { accounts } from "./accounts.mjs";

const moment = Date.parse("2026-12-15T12:00:00Z");
const instant = () => moment;
const profile = digest("sample-local-profile");
const context = { country: "BE", language: "fr", destination: "example" };
function start(broker, provider, browser = random(), choice = "one") {
  const url = broker.start(browser);
  const approval = provider.request(url);
  const callback = provider.decide(approval, choice);
  return { browser, url, callback, approval };
}

test("Code + S256, state, nonce, issuer, client and browser are bound to one short-lived sign-in", async () => {
  let time = moment;
  const now = () => time;
  const idp = await exampleIssuer(now),
    broker = signInBroker(idp, now);
  const a = start(broker, idp),
    b = start(broker, idp);
  const params = new URL(a.url).searchParams;
  assert.equal(params.get("scope"), "openid");
  assert.equal(params.get("response_type"), "code");
  assert.equal(params.get("code_challenge_method"), "S256");
  assert.equal(params.get("redirect_uri"), redirectUri);
  for (const key of ["nonce", "state", "code_challenge"])
    assert.notEqual(params.get(key), new URL(b.url).searchParams.get(key));
  assert.ok(!params.has("code_verifier"));
  await assert.rejects(broker.finish(random(), a.callback));
  const results = await Promise.allSettled([
    broker.finish(a.browser, a.callback),
    broker.finish(a.browser, a.callback),
  ]);
  assert.deepEqual(
    results.map((r) => r.status),
    ["fulfilled", "rejected"],
  );
  const key = results[0].value;
  assert.equal(key, digest(JSON.stringify([issuer, clientId, "sample-profile-one"])));
  await assert.rejects(broker.finish(a.browser, a.callback));
  assert.throws(() => idp.decide(a.approval, "two"));
  await idp.rotate();
  assert.equal(await broker.finish(b.browser, b.callback), key);
  const changed = start(broker, idp, random(), "two");
  assert.notEqual(await broker.finish(changed.browser, changed.callback), key);
  const c = start(broker, idp);
  time += 300001;
  await assert.rejects(broker.finish(c.browser, c.callback));
  const denial = start(broker, idp, random(), "decline");
  assert.equal(await broker.finish(denial.browser, denial.callback), null);
  await assert.rejects(broker.finish(denial.browser, denial.callback));
});

test("Callback errors and mismatched or duplicated fields consume the local transaction and cannot create an account", async () => {
  const idp = await exampleIssuer(instant),
    broker = signInBroker(idp, instant);
  for (const corrupt of [
    (u) => u.searchParams.delete("state"),
    (u) => u.searchParams.set("state", random()),
    (u) => u.searchParams.append("state", u.searchParams.get("state")),
    (u) => u.searchParams.append("code", "unused"),
    (u) => u.searchParams.delete("code"),
    (u) => u.searchParams.set("iss", "https://example.test"),
    (u) => u.searchParams.set("error", "access_denied"),
    (u) => (u.hash = "#code"),
    (u) => (u.pathname = "/wrong"),
    (u) => (u.hostname = "example.test"),
  ]) {
    const f = start(broker, idp);
    const url = new URL(f.callback);
    corrupt(url);
    await assert.rejects(broker.finish(f.browser, url.href));
    await assert.rejects(broker.finish(f.browser, f.callback));
  }
  const first = start(broker, idp),
    second = start(broker, idp);
  const code = new URL(first.callback).searchParams.get("code");
  const switched = new URL(second.callback);
  switched.searchParams.set("code", code);
  await assert.rejects(broker.finish(second.browser, switched.href));
  await assert.rejects(broker.finish(first.browser, first.callback));
  const offSite = new URL(broker.start(random()));
  offSite.searchParams.set("redirect_uri", "https://example.test");
  assert.throws(() => idp.request(offSite.href));
});

test("Signed identity verification handles rotation, unverified or absent email and rejects bad claims without identifying users by email", async () => {
  const pair = await generateKeyPair("RS256"),
    other = await generateKeyPair("RS256");
  const jwks = async () => ({
    keys: [{ ...(await exportJWK(pair.publicKey)), alg: "RS256", kid: "example", use: "sig" }],
  });
  const seconds = moment / 1000;
  async function attempt(change = {}, alter = false) {
    let nonce;
    const broker = signInBroker(
      {
        jwks,
        exchange: async () => ({
          id_token: await new SignJWT({
            iss: issuer,
            aud: clientId,
            nonce,
            sub: "fixture",
            iat: seconds,
            exp: seconds + 120,
            ...change,
          })
            .setProtectedHeader({ alg: "RS256", kid: "example" })
            .sign(alter ? other.privateKey : pair.privateKey),
        }),
      },
      instant,
    );
    const browser = random(),
      url = new URL(broker.start(browser));
    nonce = url.searchParams.get("nonce");
    return broker.finish(
      browser,
      redirectUri + "?state=" + url.searchParams.get("state") + "&code=" + random(),
    );
  }
  const stable = await attempt();
  assert.equal(await attempt({ email: "shared@example.test", email_verified: false }), stable);
  assert.equal(await attempt({ email: "another@example.test", email_verified: true }), stable);
  assert.notEqual(
    await attempt({ sub: "other", email: "shared@example.test", email_verified: true }),
    stable,
  );
  await assert.rejects(attempt({}, true));
  for (const changes of [
    { iss: "https://example.test" },
    { aud: "other" },
    { aud: [clientId, "other"] },
    { azp: "other" },
    { sub: "" },
    { sub: undefined },
    { nonce: undefined },
    { nonce: "wrong" },
    { iat: undefined },
    { iat: seconds + 80 },
    { iat: seconds - 600 },
    { exp: seconds - 120 },
    { exp: undefined },
    { exp: seconds - 1 },
  ])
    await assert.rejects(attempt(changes));
});

test("Existing accounts require an independent fresh original sign-in and explicit confirmation. Sign-out, unlink and identity conflicts preserve the original login", () => {
  let time = moment;
  const shop = accounts(() => time);
  const begin = (buyer) => shop.finish(shop.start(buyer), profile);
  const guest = () => shop.guest(context);
  let current = begin(guest());
  assert.equal(shop.inspect(current).buyer, null);
  assert.equal(shop.inspect(current).pending, true);
  assert.throws(() => shop.link(current));
  const signed = shop.original(guest(), "mail");
  current = begin(signed);
  assert.equal(shop.inspect(signed), null);
  assert.equal(shop.inspect(current).linked, false);
  const proven = shop.prove(current, "mail");
  assert.equal(shop.inspect(proven).linked, false);
  assert.equal(shop.inspect(proven).proof, true);
  current = shop.link(proven);
  assert.equal(shop.inspect(current).linked, true);
  assert.equal(shop.inspect(current).via, "mail");
  assert.ok(!JSON.stringify(shop.inspect(current)).includes(profile));
  const concurrent = begin(guest());
  assert.equal(shop.inspect(concurrent).buyer, "mail");
  assert.equal(shop.inspect(concurrent).via, "assistant");
  const conflict = begin(shop.original(guest(), "google"));
  assert.equal(shop.inspect(conflict).buyer, "google");
  assert.equal(shop.inspect(conflict).notice, "conflict");
  assert.throws(() => shop.unlink(begin(guest())));
  assert.throws(() => shop.prove(begin(guest()), "google"));
  const signout = shop.signOut(current);
  assert.equal(shop.inspect(current), null);
  assert.equal(shop.inspect(signout).buyer, null);
  assert.equal(shop.inspect(concurrent).buyer, "mail");
  const expired = shop.prove(begin(guest()), "mail");
  time += 61000;
  assert.throws(() => shop.unlink(expired));
  const proof = shop.prove(begin(guest()), "mail");
  const unlinked = shop.unlink(proof);
  assert.equal(shop.inspect(unlinked).buyer, "mail");
  assert.equal(shop.inspect(unlinked).linked, false);
  assert.equal(shop.inspect(concurrent), null);
  assert.equal(shop.inspect(begin(guest())).pending, true);
  assert.equal(shop.inspect(shop.original(guest(), "mail")).buyer, "mail");
  time += 1801000;
  assert.equal(shop.inspect(unlinked), null);
});

test("New profile creation is optional and atomic, denial and logout do not leave a link", () => {
  const shop = accounts(instant),
    guest = () => shop.guest(context);
  const first = shop.finish(shop.start(guest()), null);
  assert.equal(shop.inspect(first).buyer, null);
  const flow = () => shop.finish(shop.start(guest()), profile);
  const a = flow(),
    b = flow();
  const decline = shop.cancel(a);
  assert.equal(shop.inspect(decline).buyer, null);
  const c = flow();
  const created = shop.create(b);
  assert.equal(shop.inspect(created).buyer, "new");
  assert.throws(() => shop.create(c));
  assert.equal(shop.inspect(flow()).buyer, "new");
  assert.throws(() => shop.unlink(created));
  const linked = shop.prove(shop.finish(shop.start(guest()), digest("other-profile")), "google");
  const before = shop.inspect(linked);
  assert.ok(before.proof && !before.linked);
  const signed = shop.link(linked);
  assert.ok(shop.inspect(signed).linked);
  assert.equal(shop.inspect(signed).context.destination, context.destination);
});
