/** Optional October clock-change exercise, with test sale and refund documents
 * produced by the ordinary provider, warehouse and storefront paths. */
import assert from "node:assert/strict";
import { MARKETS } from "../../../packages/markets/index.mjs";
import {
  testCapture,
  refundCredit,
} from "../../../packages/commerce-server/refunds.mjs";
export const day = "2026-10-25";
export const sampleSales = [
  // UTC times deliberately span both 02:30s in Amsterdam and both local edges.
  ["2026-10-24T22:10Z", "NL", "demo-a", "demo-offer-15", 1, 6995, 0],
  ["2026-10-25T00:30Z", "BE", "demo-b", "demo-offer-6-medium", 2, 5990, 2995],
  ["2026-10-25T01:30Z", "DE", "demo-a", "demo-offer-21", 1, 2790, 2790],
  ["2026-10-25T22:45Z", "FR", "demo-b", "demo-offer-24", 1, 2990, 0],
];
async function sale(
  s,
  provider,
  [stamp, country, sellerId, offerId, quantity, total, credit],
) {
  const guest = s.createSession().token,
    employee = s.createSession(sellerId).token,
    admin = s.createSession("admin").token;
  try {
    const quote = await s.quote(guest, {
      country,
      shippingMethod: "standaard",
      lines: [{ offerId, quantity }],
    });
    const { id, totalCents } = s.place(guest, {
      quoteId: quote.id,
      idempotencyKey: "day-check-" + country,
      checkout: {
        firstName: "Demo",
        lastName: "Test",
        email: "example@example.test",
        street: "Test",
        houseNumber: "1",
        addition: "",
        postalCode: MARKETS[country].postalExample,
        city: "Test",
        phone: "0612345678",
        country,
      },
    });
    assert.equal(totalCents, total);
    const reserved = await s.reserveOrder(guest, id);
    assert.equal(reserved.portions[0].state, "reserved");
    await testCapture(s, admin, id, provider);
    const action = async (op, payload = {}) => {
      const result = await s.executePortion(
        employee,
        id,
        sellerId,
        op,
        payload,
        op,
        1,
      );
      assert.equal(result.command.state, "completed");
    };
    for (const op of ["pick", "pack", "ship", "invoice", "receipt"])
      await action(op);
    if (credit) {
      s.now = () => Date.parse(stamp) + 10 * 60 * 1000;
      s.requestReturn(guest, id, offerId, 1);
      s.seeReturn(employee, id, sellerId);
      await action("return", { lineId: reserved.lines[0].skuId, quantity: 1 });
      await action("credit");
      await refundCredit(s, admin, id, { sellerId }, provider);
      await action("refund");
    }
    const row = s.order(admin, id).portions[0].illustration;
    assert.equal(row.state, "matched");
    assert.equal(row.creditCents, credit);
  } finally {
    for (const token of [guest, employee, admin]) s.logout(token);
  }
}
export async function seedDay({ store, provider, statement }) {
  assert.equal(typeof statement, "function");
  const now = store.now;
  try {
    for (const entry of sampleSales) {
      store.now = () => Date.parse(entry[0]);
      await sale(store, provider, entry);
    }
  } finally {
    store.now = now;
  }
}
