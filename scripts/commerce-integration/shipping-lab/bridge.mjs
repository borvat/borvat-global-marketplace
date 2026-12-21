// Synthetic SDK transport. Accept one named operation, never a URL, a token
// or a browser-supplied SQL command. No external service participates.
import assert from "node:assert/strict";
import { check } from "./fixture.mjs";
export const shippingPath = "/rest/v1/rpc/seller_shipping_check_v1";
export async function shippingRequest(db, user, body) {
  assert.deepEqual(Object.keys(body).sort(), [
    "p_actor",
    "p_company",
    "p_key",
    "p_mode",
    "p_store",
  ]);
  assert.equal(body.p_actor, user);
  try {
    return { status: 200, body: await check(db, body, user) };
  } catch (e) {
    if (e.code === "42501" || e.code === "22023") {
      return {
        status: e.code === "42501" ? 403 : 400,
        body: { code: e.code, message: "unavailable" },
      };
    }
    throw e;
  }
}
