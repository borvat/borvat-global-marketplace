// An application fetch double. No credential, URL or dynamic SQL crosses
// the boundary into the test cluster. Send only the seven named parameters.
import assert from "node:assert/strict";
import { dispatch } from "./fixture.mjs";
export const dispatchPath = "/rest/v1/rpc/seller_dispatch_v1";
export async function dispatchRequest(db, user, body) {
  assert.deepEqual(Object.keys(body).sort(), [
    "p_account",
    "p_actor",
    "p_company",
    "p_group",
    "p_gtin",
    "p_page",
    "p_revision",
  ]);
  assert.equal(body.p_actor, user);
  try {
    const reply = await dispatch(db, {
      user,
      actor: body.p_actor,
      company: body.p_company,
      account: body.p_account,
      group: body.p_group,
      gtin: body.p_gtin,
      page: body.p_page,
      revision: body.p_revision,
    });
    return { body: reply, status: 200 };
  } catch (e) {
    const status = { 40001: 409, 54000: 400, 22023: 400, 42501: 403 }[e.code];
    if (!status) throw e;
    return {
      status,
      body: {
        code: e.code,
        message: "Fixture read refused",
        details: null,
        hint: null,
      },
    };
  }
}
