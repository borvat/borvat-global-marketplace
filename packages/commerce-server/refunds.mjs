/** A deliberately simulated provider path. No payout, supplier, production route or financial ledger. */
import { createHash } from "node:crypto";
import { fail } from "./commerce-errors.mjs";
import { matchesCredit, matchesInvoiceBasis } from "../markets/test-credit.mjs";
const identifier = (order, seller) =>
  createHash("sha256")
    .update(JSON.stringify([order, seller]))
    .digest("hex");
const experimental = (provider) =>
  provider?.name === "simulated" &&
  provider.simulated === true &&
  provider.durableIdempotency === true;
const referenceOf = (part) => part.references.providerRefund;

export function refundView(db, orderId, part, payment) {
  const credit = part.references.credit;
  if (
    payment.provider !== "simulated" ||
    !credit?.reference ||
    !Number.isSafeInteger(credit.totalCents)
  )
    return undefined;
  const done = referenceOf(part);
  const started = db
    .prepare(
      "SELECT 1 FROM channel_commands WHERE company=? AND source='borvat-test' AND operation='provider-refund' AND external_key=?",
    )
    .get(part.company, identifier(orderId, part.sellerId));
  return {
    state: done ? "confirmed" : started ? "checking" : "ready",
    amountCents: credit.totalCents,
    itemsCents: credit.itemsCents,
    shippingCents: credit.shippingCents,
  };
}

/** The local control settles the separate test provider. Only its own observed result reaches the order. */
export async function testCapture(store, token, orderId, provider) {
  store.require(token, "admin");
  if (!experimental(provider)) fail("PAYMENT_PROVIDER_NOT_CONFIGURED", 503);
  let order = store.order(token, orderId);
  if (
    order.payment.mode === "provider:" + provider.name &&
    order.payment.status === "succeeded"
  )
    return order;
  order = await store.startPayment(token, orderId, provider);
  const { reference } = order.payment;
  store.require(token, "admin");
  const latest = store.order(token, orderId);
  if (
    latest.cancellationRequested ||
    latest.productNotices?.length ||
    latest.payment.reference !== reference ||
    !["pending", "succeeded"].includes(latest.payment.status)
  )
    fail("PAYMENT_RECONCILIATION_REQUIRED", 409);
  provider.settle(reference, "succeeded");
  const captured = await provider.fetchStatus(reference);
  const { rawBody, headers } = provider.signedWebhook({
    eventId: "capture-" + orderId,
    orderId,
    ...captured,
  });
  const result = store.applyProviderWebhook(provider, rawBody, headers);
  if (result.outcome === "exception")
    fail("PAYMENT_RECONCILIATION_REQUIRED", 409);
  return store.order(token, orderId);
}

function adapter(provider, authorize) {
  const verify = (command, proof) => {
    const x = command.payload;
    if (
      !proof ||
      proof.status !== "refunded" ||
      proof.orderId !== x.orderId ||
      proof.idempotencyKey !== command.command_id ||
      proof.reference !== x.reference ||
      proof.amountCents !== x.amountCents ||
      proof.currency !== "EUR" ||
      typeof proof.refundReference !== "string" ||
      !/^rf_[a-f0-9]{32}$/.test(proof.refundReference)
    )
      fail("REFUND_CHECK_REQUIRED", 409);
    return {
      company: command.company_id,
      commandId: command.command_id,
      status: "completed",
      references: [proof.refundReference],
      receipt: {
        reference: proof.refundReference,
        totalCents: proof.amountCents,
        currency: proof.currency,
        creditReference: x.creditReference,
      },
    };
  };
  return {
    mode: "test",
    durableIdempotency: provider.durableIdempotency,
    async lookup(command) {
      const known = await provider.fetchRefund(command.command_id);
      if (known === null) return { kind: "absent", authoritative: true };
      return { kind: "found", evidence: verify(command, known) };
    },
    async execute(command) {
      const { amountCents, orderId, currency, reference, totalCents } =
        command.payload;
      const status = await provider.fetchStatus(reference);
      if (
        status?.reference !== reference ||
        status.status !== "succeeded" ||
        status.currency !== currency ||
        status.amountCents !== totalCents
      )
        fail("REFUND_CHECK_REQUIRED", 409);
      authorize();
      await provider.refund({
        amountCents,
        orderId,
        currency,
        reference,
        idempotencyKey: command.command_id,
      });
      // The reply to the submission is never sufficient. Look up the durable provider record.
      return verify(command, await provider.fetchRefund(command.command_id));
    },
  };
}

function claim(store, token, orderId, sellerId, provider) {
  const actor = store.require(token, "admin");
  if (!experimental(provider)) fail("PAYMENT_PROVIDER_NOT_CONFIGURED", 503);
  const order = store.order(token, orderId);
  const part = order.portions.find((p) => p.sellerId === sellerId);
  if (!part) fail("NOT_FOUND", 404);
  const { credit, invoice, return: received } = part.references;
  const lines = order.lines.filter((l) => l.sellerId === sellerId);
  if (
    order.currency !== "EUR" ||
    !["credited", "refund_recorded"].includes(part.state) ||
    !matchesInvoiceBasis(order, invoice) ||
    !matchesCredit(credit, lines, invoice, received) ||
    (order.shippingCents > 0 && order.portions.length !== 1) ||
    invoice.shippingCents !==
      (order.portions.length === 1 ? order.shippingCents : 0)
  )
    fail("CREDIT_NOT_CONFIRMED", 409);
  if (
    order.payment.mode !== "provider:" + provider.name ||
    !order.payment.reference ||
    !(
      order.payment.status === "succeeded" ||
      (order.payment.status === "refunded" && referenceOf(part))
    )
  )
    fail("PAYMENT_RECONCILIATION_REQUIRED", 409);
  if (
    order.portions.reduce(
      (n, x) =>
        n +
        (x === part ? credit.totalCents : (referenceOf(x)?.totalCents ?? 0)),
      0,
    ) > order.totalCents
  )
    fail("REFUND_CHECK_REQUIRED", 409);
  const payload = {
    amountCents: credit.totalCents,
    totalCents: order.totalCents,
    creditReference: credit.reference,
    currency: "EUR",
    reference: order.payment.reference,
    orderId,
    sellerId,
    provider: provider.name,
  };
  return { part, order, actor, payload };
}

export async function refundCredit(
  store,
  token,
  orderId,
  { sellerId, ...extra },
  provider,
) {
  if (typeof sellerId !== "string" || Object.keys(extra).length)
    fail("INVALID_ACTION_PAYLOAD");
  const read = () => claim(store, token, orderId, sellerId, provider);
  const { part, order, actor, payload } = read();
  if (referenceOf(part)) return order;
  const authorize = () => {
    const current = read();
    if (
      current.actor.user !== actor.user ||
      current.part.company !== part.company ||
      JSON.stringify(current.payload) !== JSON.stringify(payload)
    )
      fail("REFUND_CHECK_REQUIRED", 409);
    return current;
  };
  const task = store.journal.enqueue(store.worker, {
    company: part.company,
    operation: "provider-refund",
    source: "borvat-test",
    externalKey: identifier(orderId, sellerId),
    payload,
  });
  const result = await store.journal.run(
    store.worker,
    part.company,
    task.id,
    adapter(provider, authorize),
  );
  const receipt = result.result?.receipt;
  if (result.state !== "completed" || !receipt)
    fail("REFUND_CHECK_REQUIRED", 409);
  return store.tx(() => {
    const current = authorize();
    if (referenceOf(current.part)) return current.order;
    if (
      receipt.creditReference !== payload.creditReference ||
      receipt.totalCents !== payload.amountCents ||
      receipt.currency !== payload.currency ||
      store.db
        .prepare(
          "SELECT 1 FROM portions WHERE json_extract(refs,'$.providerRefund.reference')=?",
        )
        .get(receipt.reference)
    )
      fail("REFUND_CHECK_REQUIRED", 409);
    store.db
      .prepare("UPDATE portions SET refs=? WHERE order_id=? AND seller=?")
      .run(
        JSON.stringify({ ...current.part.references, providerRefund: receipt }),
        orderId,
        sellerId,
      );
    store.audit(actor.user, "provider-refund", orderId, {
      seller: sellerId,
      command: task.id,
      ...receipt,
    });
    const sum = current.order.portions.reduce(
      (n, p) => n + (referenceOf(p)?.totalCents ?? 0),
      receipt.totalCents,
    );
    if (sum === order.totalCents) {
      for (const status of ["refund_pending", "refunded"])
        store.applyPaymentEvent(orderId, {
          status,
          eventId: status + "-" + task.id,
          amountCents: sum,
          currency: "EUR",
          actor: "provider:" + provider.name,
          action: "provider-refund-total",
          provider: provider.name,
          reference: payload.reference,
          strictReference: true,
        });
    }
    return store.order(token, orderId);
  });
}

/** A partial credit cannot authorize a whole-order refund status. */
export function fullyRefunded(db, orderId) {
  const rows = db
    .prepare("SELECT state,refs FROM portions WHERE order_id=?")
    .all(orderId);
  const total = JSON.parse(
    db.prepare("SELECT body FROM orders WHERE id=?").get(orderId).body,
  ).totalCents;
  let sum = 0;
  for (const row of rows) {
    const { providerRefund: receipt, credit } = JSON.parse(row.refs);
    if (
      !["credited", "refund_recorded"].includes(row.state) ||
      !receipt ||
      !credit ||
      receipt.creditReference !== credit.reference ||
      receipt.currency !== "EUR" ||
      !Number.isSafeInteger(receipt.totalCents) ||
      receipt.totalCents <= 0 ||
      receipt.totalCents !== credit.totalCents
    )
      return false;
    sum += receipt.totalCents;
  }
  return sum === total;
}
