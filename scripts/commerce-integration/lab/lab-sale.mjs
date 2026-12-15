/** Disposable prehistory shared by the day-close and account-balance exercises.
 * Payment, warehouse, finance and credit still go through the ordinary test flows. */
import assert from "node:assert/strict";
import { MARKETS } from "../../../packages/markets/index.mjs";
import { testCapture } from "../../../packages/commerce-server/refunds.mjs";
export async function labReservation(
  s,
  guest,
  { country, offerId, quantity, total, key },
) {
  const quote = await s.quote(guest, {
    country,
    shippingMethod: "standaard",
    lines: [{ offerId, quantity }],
  });
  const { id, totalCents } = s.place(guest, {
    quoteId: quote.id,
    idempotencyKey: key,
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
  return reserved;
}
export async function labSale(
  s,
  provider,
  { country, sellerId, offerId, quantity, total, key },
  delivered,
) {
  const guest = s.createSession().token,
    employee = s.createSession(sellerId).token,
    admin = s.createSession("admin").token;
  try {
    const reserved = await labReservation(s, guest, {
      country,
      offerId,
      quantity,
      total,
      key,
    });
    const { id } = reserved;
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

    async function returnUnit() {
      s.requestReturn(guest, id, offerId, 1);
      s.seeReturn(employee, id, sellerId);
      await action("return", { lineId: reserved.lines[0].skuId, quantity: 1 });
      await action("credit");
    }
    const read = () => s.order(admin, id);
    if (delivered)
      await delivered({ read, returnUnit, admin, id, action, guest });
    return read();
  } finally {
    for (const token of [guest, employee, admin]) s.logout(token);
  }
}
