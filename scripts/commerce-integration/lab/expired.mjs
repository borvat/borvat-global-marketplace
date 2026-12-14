/** A cancelled Dutch reservation, followed by sale of all remaining units
 * to a second buyer in Belgium, and a contradictory test charge. */
import assert from "node:assert/strict";
import { labReservation, labSale } from "./lab-sale.mjs";
import { closeExpiredIntent } from "../../../packages/commerce-server/expired-payment.mjs";

export async function seedExpired({ store: s, provider }) {
  const guest = s.createSession().token,
    admin = s.createSession("admin").token;
  const now = s.now;
  const availability = async () =>
    (await s.receivers["company-demo-b"].availability())["sku-prd_004"];
  const offerId = "demo-offer-4";
  try {
    assert.equal(await availability(), 2);
    // Only the disposable order clock is offset. The reservation is due
    // after 15 minutes. Leave distinct times in the operator's chronology.
    s.now = () => now() - 22 * 60 * 1000;
    const { id } = await labReservation(s, guest, {
      offerId,
      country: "NL",
      quantity: 1,
      total: 8900,
      key: "late-charge-first",
    });
    await s.startPayment(guest, id, provider);
    assert.equal(await availability(), 1);
    s.now = () => now() - 6 * 60 * 1000;
    // Expiry alone cannot authorize release of a pending provider intent.
    assert.equal((await s.expireUnpaid(admin)).results.length, 0);
    const cancelled = await closeExpiredIntent(s, admin, id, provider);
    assert.equal(cancelled.portions[0].state, "cancelled");
    assert.equal(await availability(), 2);
    s.now = () => now() - 4 * 60 * 1000;
    const sold = await labSale(s, provider, {
      sellerId: "demo-b",
      offerId,
      country: "BE",
      quantity: 2,
      total: 17800,
      key: "late-charge-second",
    });
    assert.equal(sold.portions[0].illustration.state, "matched");
    assert.equal(await availability(), 0);
    s.now = now;
    const reference = cancelled.payment.reference;
    // Explicit synthetic inconsistency. An ordinary capture cannot overwrite
    // the provider's cancellation decision.
    provider.settle(reference, "succeeded");
    const eventId = "test-late-" + id;
    const event = provider.signedWebhook({
      orderId: id,
      eventId,
      ...(await provider.fetchStatus(reference)),
    });
    const send = () =>
      s.applyProviderWebhook(provider, event.rawBody, event.headers);
    assert.deepEqual(send(), {
      outcome: "exception",
      kind: "INVALID_PAYMENT_TRANSITION",
    });
    assert.equal(send().outcome, "duplicate");
    assert.equal(s.order(guest, id).payment.expiredCharge.state, "review");
    assert.equal(await availability(), 0);
    return { id, eventId, replacement: sold.id };
  } finally {
    s.now = now;
    s.logout(guest);
    s.logout(admin);
  }
}
