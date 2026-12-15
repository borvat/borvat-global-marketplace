/** Only for a fresh, synthetic team lab. Each demonstration saves an actual
 * simulator receipt before interrupting the reply. Never accept user data. */
import assert from "node:assert/strict";
import {
  testCapture,
  refundCredit,
} from "../../../packages/commerce-server/refunds.mjs";

import { commandReview } from "../../../packages/commerce-server/command-review.mjs";
export function execute(s, token, id, seller, action, round = 1, payload = {}) {
  return s.executePortion(token, id, seller, action, payload, action, round);
}
async function loseWarehouseReply(receiver, op, operation) {
  const send = receiver.execute;
  let committed = 0;
  receiver.execute = async (event) => {
    assert.equal(event.operation, op);
    const proof = await send(event);
    assert.equal(proof.status, "completed");
    committed++;
    throw Error("Synthetic reply loss");
  };
  try {
    const result = await operation();
    assert.equal(committed, 1);
    assert.equal(result.command.state, "unknown");
  } finally {
    receiver.execute = send;
  }
}

export async function interruptStep({
  s,
  provider,
  admin,
  guest,
  employee,
  company,
  id,
  seller,
  offerId,
  sku,
  action,
  inspection = "released",
}) {
  assert.ok(["invoice", "provider-refund", "inspect"].includes(action));
  await testCapture(s, admin, id, provider);
  const step = (op, round, payload) =>
    execute(s, employee, id, seller, op, round, payload);
  const run = async (...args) =>
    assert.equal((await step(...args)).command.state, "completed");
  for (const op of ["pick", "pack", "ship"]) await run(op);
  if (action === "invoice") {
    await loseWarehouseReply(s.receivers[company], action, () => step(action));
    return;
  }
  await run("invoice");
  await run("receipt");
  for (let round = 1; round <= (action === "inspect" ? 1 : 2); round++) {
    s.requestReturn(guest, id, offerId, 1, round);
    s.seeReturn(employee, id, seller, round);
    await run("return", round, { lineId: sku, quantity: 1 });
    await run("credit", round);
    const request = () =>
      refundCredit(s, admin, id, { sellerId: seller, round }, provider);
    if (round === 2) {
      let committed = 0;
      const pay = provider.refund;
      provider.refund = async (data) => {
        const response = await pay.call(provider, data);
        assert.equal(response.status, "refunded");
        committed++;
        throw Error("Lost result from second simulator refund");
      };
      try {
        await assert.rejects(request(), /REFUND_CHECK_REQUIRED/);
        assert.equal(committed, 1);
      } finally {
        provider.refund = pay;
      }
    } else {
      await request();
      await run("refund", round);
    }
  }
  if (action === "inspect")
    await loseWarehouseReply(s.receivers[company], action, () =>
      step("inspect", 1, { disposition: inspection }),
    );
}
export async function prepareRecovery({ store: s, provider }) {
  const seller = "demo-b",
    offerId = "demo-offer-6-medium";
  const employee = s.createSession(seller).token;
  const admin = s.createSession("admin").token;
  try {
    assert.equal(commandReview(s, admin, 1, provider).total, 0);
    for (const action of ["invoice", "provider-refund", "inspect"]) {
      const guest = s.createSession().token;
      try {
        const quantity = action === "provider-refund" ? 2 : 1;
        const quote = await s.quote(guest, {
          country: "NL",
          shippingMethod: "standaard",
          lines: [{ offerId, quantity }],
        });
        const { id, totalCents } = s.place(guest, {
          quoteId: quote.id,
          idempotencyKey: "training-" + action,
          checkout: {
            firstName: "Demo",
            lastName: "Test",
            email: "sample@example.test",
            street: "Test",
            houseNumber: "12",
            addition: "",
            postalCode: "1234 AB",
            city: "Utrecht",
            phone: "0612345678",
            country: "NL",
          },
        });
        assert.equal(totalCents, quantity === 2 ? 5990 : 3490);
        const {
          portions: [part],
        } = await s.reserveOrder(guest, id);
        assert.equal(part.sellerId, seller);
        assert.equal(part.state, "reserved");
        await interruptStep({
          s,
          provider,
          admin,
          guest,
          employee,
          company: part.company,
          id,
          seller,
          offerId,
          sku: "sku-prd_006-medium",
          action,
          inspection: "held",
        });
      } finally {
        s.logout(guest);
      }
    }
    const pending = commandReview(s, admin, 1, provider);
    assert.equal(pending.total, 3);
    assert.ok(
      pending.entries.every(
        (entry) =>
          entry.state === "unknown" && entry.canCheck && entry.attempts === 1,
      ),
    );
    assert.equal(
      pending.entries.find((e) => e.operation === "provider-refund").round,
      2,
    );
  } finally {
    s.logout(employee);
    s.logout(admin);
  }
}
