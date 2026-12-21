import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "./_settlement-support.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";

const workspace = "x-borvat-test-workspace";
const preview = "seller-weekly-preview";

test("the read-only weekly projection follows the signed-in test shop, including across stale tabs", async (t) => {
  const { s, a, b, admin, buyer, read } = await sample(t);
  const local = "http://localhost:4176";
  function harness(origin) {
    const handle = createCommerceHandler({ store: s, origin });
    const call = (token, path, headers = {}, method = "GET") =>
      handle(
        new Request(origin + "/api/commerce/" + path, {
          method,
          headers: {
            cookie:
              (origin.startsWith("https") ? "__Host-" : "") +
              "borvat-test=" +
              token,
            origin,
            "content-type": "application/json",
            ...headers,
          },
          ...(method === "POST" && { body: "{}" }),
        }),
      );
    async function bind(token) {
      const session = await call(
        token,
        "session",
        { "x-borvat-test-bind": "workspace" },
        "POST",
      );
      assert.equal(session.status, 200);
      const view = session.headers.get(workspace);
      assert.ok(view);
      return { [workspace]: view };
    }
    return { call, bind };
  }
  const { call, bind } = harness(local);
  const first = await bind(a);
  const second = await bind(b);
  const offers = await call(a, "offers", first);
  assert.equal((await offers.json()).weeklyPreview, true);
  const result = await call(a, preview, first);
  assert.equal(result.status, 200);
  assert.match(result.headers.get("cache-control"), /no-store/);
  const summary = await result.json();
  assert.deepEqual(summary, read());
  assert.doesNotMatch(
    JSON.stringify(summary),
    /email|phone|firstName|checkout|address|@|seller-b|test-b/i,
  );
  assert.deepEqual(await (await call(b, preview, second)).json(), read(b));
  assert.equal((await call(b, preview, first)).status, 409);
  assert.equal((await call(a, preview)).status, 409);
  assert.equal(
    (await call(a, preview + "?seller=seller-b", first)).status,
    422,
  );
  assert.equal((await call(a, preview, first, "POST")).status, 405);
  assert.equal(
    (await call(a, preview, { ...first, "sec-fetch-site": "cross-site" }))
      .status,
    403,
  );
  for (const token of [admin, buyer])
    assert.equal((await call(token, preview, await bind(token))).status, 403);
  const secure = harness("https://review.invalid");
  const remote = await secure.bind(a);
  assert.equal((await secure.call(a, preview, remote)).status, 404);
  assert.equal(
    (await (await secure.call(a, "offers", remote)).json()).weeklyPreview,
    undefined,
  );
});
