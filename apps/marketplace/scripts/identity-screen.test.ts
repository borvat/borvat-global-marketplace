import assert from "node:assert/strict";
import { test } from "node:test";
import {
  authorizeStep,
  consentDetails,
  validateAuthorizationId,
  consentDestination,
  internalDestination,
  sessionOwner,
} from "../src/lib/identity-screen";

const id = "test_req_123";
const owner = "buyer-a";
const callback = "https://agent.example.invalid/connect?language=nl";
const result = callback + "&code=example&state=unit";
const details = {
  authorization_id: id,
  client: {
    id: "example",
    name: "Test client",
    uri: "https://agent.example.invalid",
    logo_uri: "https://logo.invalid",
  },
  user: { id: owner, email: "unused@example.invalid" },
  scope: "openid profile email",
  redirect_uri: callback,
};
const panel = () => consentDetails(details, id, owner);
test("local destinations preserve product and consent state and ignore ambiguous paths", () => {
  const target = "/.lovable/oauth/consent?authorization_id=test_req_123";
  for (const path of [
    target,
    "/orders?order=4",
    "/product/cup?offer=pack&reel=abc",
    "/search?q=cr%C3%A8me%20bleue",
    "/search?q=look%2Fup",
  ])
    assert.equal(internalDestination(path), path);
  for (const path of [
    null,
    undefined,
    1234,
    [],
    "",
    " #a",
    "/ /",
    "//invalid.test",
    "/\\invalid.test",
    "/\t/invalid.test",
    "https://invalid.test",
    "/%2Foutside",
    "/%5coutside",
    "/../over",
    "/auth?next=%2Fauth",
    "/anything\nmore",
    "/a%00b",
    "/a%0Ab",
    "/a%",
    "/search?x=3\n",
    "/".repeat(2200),
  ])
    assert.equal(internalDestination(path), "/");
});
test("use the installed provider's singular scope field and give the UI no email, logo or user token", () => {
  const view = panel();
  assert.deepEqual(view.scopes, ["openid", "profile", "email"]);
  assert.equal(view.client, "Test client");
  assert.equal(view.account, owner);
  assert.equal(view.request, id);
  assert.equal(view.redirect, callback);
  assert.doesNotMatch(JSON.stringify(view), /unused|logo|@|token/);
  for (const bad of [
    { authorization_id: "other" },
    { client: null },
    { scope: "" },
    { scope: "openid \\u0000" },
    { scope: ["email"] },
    { user: { id: "other" } },
    { redirect_uri: "mailto:nobody@example.invalid" },
    { client: { id: "a", name: "x\u202e.com" } },
  ]) {
    assert.throws(() => consentDetails({ ...details, ...bad }, id, owner));
  }
  for (const bad of [null, {}, [], undefined, ".", "a/b", "a?b", "a#b", "%61", "x".repeat(257)])
    assert.throws(() => validateAuthorizationId(bad));
});
test("authorization return is an issuer result bound to the displayed callback, not a local next path", () => {
  assert.equal(consentDestination(result, callback), result);
  assert.equal(
    consentDestination("https://agent.example.invalid/?error=access_denied"),
    "https://agent.example.invalid/?error=access_denied",
  );
  assert.ok(consentDestination("http://127.0.0.1:4143/?code=fixture"));
  for (const bad of [
    "https://agent.example.invalid/path?language=nl&code=x",
    callback,
    callback + "&code=one&code=two",
    "https://agent.example.invalid/connect?code=one",
    result + "&error=denied",
    result + "#hash",
    "https://another.invalid/connect?language=nl&code=x",
    "http://agent.example.invalid/connect?language=nl&code=x",
    "https://user@agent.example.invalid/connect?language=nl&code=x",
    "javascript:void 0",
  ])
    assert.throws(() => consentDestination(bad, callback));
});
test("account-bound decisions re-read the exact panel and request one explicit, non-navigating decision", async () => {
  const log = [];
  const auth = {
    getUser: async () => ({ data: { user: { id: owner } }, error: null }),
    oauth: {
      getAuthorizationDetails: async () => ({ data: details, error: null }),
      approveAuthorization: async (...args) => {
        log.push(["allow", ...args]);
        return { data: { redirect_url: result }, error: null };
      },
      denyAuthorization: async (...args) => {
        log.push(["deny", ...args]);
        return { data: { redirect_url: callback + "&error=access_denied" }, error: null };
      },
    },
  };
  const panelValue = panel();
  assert.equal(await authorizeStep(auth, panelValue, false), callback + "&error=access_denied");
  assert.equal(await authorizeStep(auth, panelValue, true), result);
  assert.deepEqual(log, [
    ["deny", id, { skipBrowserRedirect: true }],
    ["allow", id, { skipBrowserRedirect: true }],
  ]);
  for (const changed of [
    { scope: "email" },
    { client: { ...details.client, id: "other" } },
    { redirect_uri: "https://other.invalid" },
    { user: { id: "other" } },
  ]) {
    const oauth = {
      ...auth.oauth,
      getAuthorizationDetails: async () => ({ data: { ...details, ...changed }, error: null }),
    };
    await assert.rejects(authorizeStep({ ...auth, oauth }, panelValue, true));
  }
  await assert.rejects(
    authorizeStep(
      { ...auth, getUser: async () => ({ data: { user: null }, error: null }) },
      panelValue,
      true,
    ),
  );
  assert.equal(log.length, 2);
});
test("a successful auth call is insufficient when the caller's session does not match", async () => {
  const auth = (id) => ({
    getUser: async () => ({ data: { user: id ? { id } : null }, error: null }),
  });
  assert.equal(await sessionOwner(auth(owner), owner), owner);
  await assert.rejects(sessionOwner(auth("another"), owner));
  await assert.rejects(sessionOwner(auth("")));
  await assert.rejects(
    sessionOwner({
      getUser: async () => ({ data: { user: { id: owner } }, error: { message: "offline" } }),
    }),
  );
});
