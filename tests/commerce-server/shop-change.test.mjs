import test from "node:test";
import assert from "node:assert/strict";
import { start } from "./_lab-support.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";

const origin = "http://127.0.0.1:4175";
const field = "x-borvat-test-workspace";
function lab(t) {
  const { s, a, b, buyer, admin, provider } = start(t);
  const options = {
    origin,
    store: s,
    payments: { provider, enableTestCapture: true },
    testMerchants: { scope: "test-merchant-desk-v1" },
  };
  const serve = createCommerceHandler(options);
  function call(
    token,
    path = "session",
    view,
    method = "GET",
    handler = serve,
  ) {
    return handler(
      new Request(origin + "/api/commerce/" + path, {
        method,
        headers: {
          origin,
          "content-type": "application/json",
          ...(token && { cookie: "borvat-test=" + token }),
          ...(view !== undefined && { [field]: view }),
        },
        ...(method === "POST" && { body: "{}" }),
      }),
    );
  }
  return { s, a, b, buyer, admin, options, call };
}

test("A merchant tab detects a replaced local session before reading or acting on a different shop", async (t) => {
  const { s, a, b, buyer, admin, call } = lab(t);
  const get = await call(a);
  const v = get.headers.get(field);
  assert.match(v, /^[a-f0-9]{64}$/);
  assert.equal((await get.json()).seller, "seller-a");
  assert.equal((await call(a, "session", v, "POST")).headers.get(field), v);
  assert.equal((await call(a, "orders", v)).status, 200);
  assert.equal((await call(buyer)).headers.has(field), false);
  for (const other of [b, admin, buyer, null]) {
    const read = await call(other, "orders", v);
    assert.equal(read.status, 409);
    assert.deepEqual(await read.json(), { error: "STALE_TEST_WORKSPACE" });
    const stale = await call(other, "logout", v, "POST");
    assert.equal(stale.status, 409);
    assert.equal(stale.headers.has("set-cookie"), false);
    assert.equal(stale.headers.has(field), false);
    if (other) assert.ok(s.identity(other));
  }
  const bView = (await call(b)).headers.get(field);
  assert.notEqual(bView, v);
  assert.equal((await call(b, "logout", bView, "POST")).status, 200);
  assert.equal(s.identity(b), null);
  assert.equal((await call(b, "session", bView, "POST")).status, 409);
  assert.equal((await call(a, "session", v)).status, 200);
});

test("Even another login by the same synthetic employee has its own view. No new access right or cookie.", async (t) => {
  const { s, a, options, call } = lab(t);
  const v = (await call(a)).headers.get(field);
  assert.ok(v);
  const same = s.createSession(s.identity(a).user);
  assert.equal((await call(same.token, "orders", v)).status, 409);
  const active = await call(same.token);
  assert.notEqual(active.headers.get(field), v);
  assert.equal(active.headers.has("set-cookie"), false);
  assert.equal((await call(undefined, "orders", v)).status, 409);
  assert.equal((await call(undefined, "orders")).status, 401);
  assert.equal(
    (
      await call(
        a,
        "session",
        undefined,
        "GET",
        createCommerceHandler({ ...options, testMerchants: null }),
      )
    ).headers.has(field),
    false,
  );
  // A label alone is never an identity. A current cookie does not make an arbitrary label current.
  assert.equal((await call(a, "session", "0".repeat(64))).status, 409);
});
test("Connected staff outside the merchant rehearsal can bind a support draft to the current session without changing older API clients", async (t) => {
  const { a, b, options, call } = lab(t);
  const serve = createCommerceHandler({ ...options, testMerchants: null });
  const get = await serve(
    new Request(origin + "/api/commerce/session", {
      headers: {
        cookie: "borvat-test=" + a,
        "x-borvat-test-bind": "workspace",
      },
    }),
  );
  const view = get.headers.get(field);
  assert.match(view, /^[a-f0-9]{64}$/);
  assert.equal(
    (await call(a, "merchant-support", view, "GET", serve)).status,
    200,
  );
  for (const path of ["merchant-support", "orders/old/support"]) {
    const stale = await call(b, path, view, "POST", serve);
    assert.equal(stale.status, 409);
    assert.deepEqual(await stale.json(), { error: "STALE_TEST_WORKSPACE" });
  }
});
