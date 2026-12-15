/** Optional October clock-change exercise, with test sale and refund documents
 * produced by the ordinary provider, warehouse and storefront paths. */
import assert from "node:assert/strict";
import { labSale } from "./lab-sale.mjs";
import { refundCredit } from "../../../packages/commerce-server/refunds.mjs";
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
  const order = await labSale(
    s,
    provider,
    {
      country,
      sellerId,
      offerId,
      quantity,
      total,
      key: "day-check-" + country,
    },
    async ({ returnUnit, admin, id, action }) => {
      if (credit) {
        s.now = () => Date.parse(stamp) + 10 * 60 * 1000;
        await returnUnit();
        await refundCredit(s, admin, id, { sellerId }, provider);
        await action("refund");
      }
    },
  );
  const row = order.portions[0].illustration;
  assert.equal(row.state, "matched");
  assert.equal(row.creditCents, credit);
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
