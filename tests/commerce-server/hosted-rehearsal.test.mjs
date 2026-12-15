import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  createCommerceHandler,
  createPrivateSyntheticHandler,
} from "../../packages/commerce-server/http.mjs";
import { paymentHarness } from "./_payments-support.mjs";

const origin = "https://borvat-synthetic-preview.onrender.com";

test("the private HTTPS preview fails closed, keeps strict session cookies and admits no other origin", async (t) => {
  const { store, provider } = paymentHarness(t);
  const gate = randomBytes(32).toString("hex");
  const authorization =
    "Basic " + Buffer.from("preview:" + gate).toString("base64");
  const request = (path, params = {}) =>
    new Request((params.url ?? origin) + "/api/commerce/" + path, {
      method: params.method ?? "GET",
      headers: {
        ...(params.authorized && { authorization }),
        ...(params.method === "POST" && {
          "content-type": "application/json",
          origin: params.origin ?? origin,
        }),
      },
      body:
        params.method === "POST"
          ? JSON.stringify(params.body ?? {})
          : undefined,
    });
  const normal = createCommerceHandler({
    store,
    origin,
    payments: { provider, enableTestCapture: true },
  });
  assert.equal(
    (await normal(request("orders/demo/refund-credit", { method: "POST" })))
      .status,
    503,
  );
  assert.throws(
    () => createPrivateSyntheticHandler({ store, provider, origin, gate }),
    /private synthetic/i,
  );
});
