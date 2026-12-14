/** Post-payout synthetic return after two separately checked-out sales.
 * Provider cash and the shop's applied refund and accounting evidence are
 * three distinct facts. Only the latter two can complete this exercise. */
import assert from "node:assert/strict";
import { labSale } from "./lab-sale.mjs";
import { fail } from "../../../packages/commerce-server/commerce-errors.mjs";
import { refundCredit } from "../../../packages/commerce-server/refunds.mjs";
import { hash, canonical } from "../../../packages/commerce-server/store.mjs";

const scope = "isolated-refund-balance-v1";
export async function seedShortfall(lab) {
  const { store: s, provider, balances } = lab;
  const b = await labSale(s, provider, {
    country: "BE",
    sellerId: "demo-b",
    offerId: "demo-offer-6-medium",
    quantity: 3,
    total: 8985,
    key: "balance-order-b",
  });
  const sellerId = "demo-a";
  await labSale(
    s,
    provider,
    {
      country: "NL",
      sellerId,
      offerId: "demo-offer-15",
      quantity: 1,
      total: 6995,
      key: "balance-order-a",
    },
    async ({ read, returnUnit, admin, id, guest }) => {
      balances.observe([read(), b]);
      await returnUnit();
      await assert.rejects(refundCredit(s, admin, id, { sellerId }, provider), {
        message: "REFUND_CHECK_REQUIRED",
      });
      const pending = s.order(guest, id);
      assert.equal(pending.payment.status, "succeeded");
      assert.equal(pending.portions[0].refund.state, "checking");
      assert.deepEqual(pending.portions[0].settledReturns, []);
      assert.equal(read().portions[0].illustration.state, "provider");
      const view = shortfallReview(lab).read(admin);
      assert.equal(view.stage, "extract");
      assert.equal(view.deficitCents, 6000);
      assert.equal(view.otherBalanceCents, 8985);
    },
  );
  return shortfallReview(lab);
}

function view(s, balances, token) {
  const actor = s.require(token, "admin");
  if (actor.seller) fail("INDEPENDENT_REVIEW_REQUIRED", 403);
  const { primary, other, key, phase, revision: source } = balances.snapshot();
  const { row, lines, balance, debits } = primary;
  const order = s.order(token, row.order_id),
    part = order.portions[0];
  const { credit, providerRefund: applied, refund } = part.references;
  const proof = debits[0];
  const journal = s.journal.row(key);
  const request = journal && JSON.parse(journal.envelope).payload;
  const synced = !!applied && proof?.ref === applied.reference;
  const completed = synced && part.state === "refund_recorded" && !!refund;
  const healthy =
    phase >= 0 &&
    order.portions.length === 1 &&
    part.sellerId === row.seller &&
    part.company === row.company &&
    order.totalCents === row.amount &&
    order.payment.reference === row.charge &&
    order.payment.mode === "provider:simulated" &&
    order.payment.status === (synced ? "refunded" : "succeeded") &&
    !part.returnReview &&
    !order.cancellationRequested &&
    credit?.totalCents === row.amount &&
    !!credit.reference &&
    part.illustration?.state ===
      (completed ? "matched" : synced ? "refund" : "provider") &&
    (!applied ||
      (synced &&
        applied.totalCents === row.amount &&
        applied.creditReference === credit.reference)) &&
    !!refund === completed &&
    journal?.company === row.company &&
    journal.operation === "provider-refund" &&
    journal.source === "borvat-test" &&
    request?.amountCents === row.amount &&
    request?.orderId === row.order_id &&
    request?.sellerId === row.seller &&
    request?.reference === row.charge &&
    request?.currency === "EUR" &&
    request?.creditReference === credit.reference &&
    (synced ? journal.state === "completed" : journal.state !== "rejected");
  const stage = !healthy
    ? "exception"
    : completed
      ? "complete"
      : synced
        ? "accounting"
        : proof
          ? "lookup"
          : ["extract", "supplement", "review", "retry"][phase];
  const owner = lines[2]?.actor;
  const canApply =
    stage === "extract" ||
    (stage === "supplement" && actor.user === owner) ||
    (stage === "review" && actor.user !== owner);
  const revision = hash(
    canonical([source, stage, journal?.id ?? null, credit?.reference ?? null]),
  );
  const name = (seller) =>
    s.db.prepare("SELECT name FROM sellers WHERE id=?").get(seller)?.name;
  return {
    source,
    report: {
      stage,
      revision,
      canApply,
      orderId: order.id,
      seller: row.seller,
      shop: name(row.seller),
      otherShop: name(other.row.seller),
      otherBalanceCents: other.balance,
      amountCents: row.amount,
      balanceCents: balance,
      deficitCents: proof ? 0 : Math.max(row.amount - balance, 0),
      capturedCents: row.amount,
      refundedCents: proof ? -proof.amount : 0,
      applied: synced,
      booked: completed,
      timeline: lines.map(({ kind, amount, stamp, ref, actor: who }) => ({
        kind,
        amountCents: amount,
        at: stamp,
        ...(kind !== "refund" && { reference: ref }),
        ...(who !== "simulator" && { mine: actor.user === who }),
      })),
    },
  };
}

export function shortfallReview({ store, balances }) {
  if (!balances) throw Error("The test balance exercise is disabled");
  const read = (token) => view(store, balances, token).report;
  return {
    scope,
    read,
    summary(token) {
      store.require(token, "admin");
      try {
        return read(token);
      } catch {
        return { stage: "unavailable" };
      }
    },
    apply(token, body) {
      const who = store.require(token, "admin");
      if (
        !body ||
        Object.keys(body).length !== 2 ||
        typeof body.revision !== "string" ||
        !["extract", "supplement", "review"].includes(body.step)
      )
        fail("INVALID_ACTION_PAYLOAD", 422);
      const { report: current, source: revision } = view(
        store,
        balances,
        token,
      );
      if (body.revision !== current.revision || body.step !== current.stage)
        fail("TEST_BALANCE_CHANGED", 409);
      balances.record(who.user, { revision, step: body.step });
      return read(token);
    },
  };
}
