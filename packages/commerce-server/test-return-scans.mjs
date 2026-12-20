/** A return hand-in is distinct from a request, a warehouse arrival, a
 * refund or a stock movement. Reads must survive an absent fixture writer. */
import { holdDeadline } from "../markets/settlement.mjs";
import { fail } from "./commerce-errors.mjs";
import { roundOf, changed, firstNotices } from "./return-series.mjs";

export const returnScanTables = `
 CREATE TABLE IF NOT EXISTS test_return_scans(
 order_id TEXT NOT NULL,seller TEXT NOT NULL,company TEXT NOT NULL,
 round INTEGER NOT NULL CHECK(round>0),offer TEXT NOT NULL,units INTEGER NOT NULL CHECK(units>0),
 opened INTEGER NOT NULL,scanned INTEGER NOT NULL CHECK(scanned>=opened),actor TEXT NOT NULL REFERENCES users(id),
 PRIMARY KEY(order_id,seller,round), FOREIGN KEY(order_id,seller) REFERENCES portions(order_id,seller));
 CREATE TRIGGER IF NOT EXISTS return_scan_update BEFORE UPDATE ON test_return_scans
 BEGIN SELECT RAISE(ABORT,'RETURN_SCAN_IMMUTABLE'); END;
 CREATE TRIGGER IF NOT EXISTS return_scan_delete BEFORE DELETE ON test_return_scans
 BEGIN SELECT RAISE(ABORT,'RETURN_SCAN_IMMUTABLE'); END;
 CREATE TRIGGER IF NOT EXISTS return_scan_replace BEFORE INSERT ON test_return_scans
 WHEN EXISTS(SELECT 1 FROM test_return_scans WHERE order_id=NEW.order_id AND seller=NEW.seller AND round=NEW.round)
 BEGIN SELECT RAISE(ABORT,'RETURN_SCAN_IMMUTABLE'); END;
`;

const positive = (n) => Number.isSafeInteger(n) && n > 0;

// A customer can file early. The separate physical hand-in needs the
// actual units, even across a split dispatch or a second return round.
export function handInFacts(part, lines, at) {
  const n = part.returnNotice;
  const ours = lines.filter((l) => l.sellerId === part.sellerId);
  const index = ours.findIndex((l) => l.offerId === n?.offerId);
  const line = ours[index];
  const opened = Date.parse(n?.requestedAt);
  if (
    !line ||
    line.company !== part.company ||
    n.sellerId !== part.sellerId ||
    !positive(opened) ||
    !positive(n.units) ||
    !positive(line.packQuantity) ||
    !positive(line.quantity) ||
    !positive(at) ||
    at < opened ||
    ours.filter((l) => l.skuId === line.skuId || l.offerId === line.offerId)
      .length !== 1
  )
    changed();
  let prior = 0;
  for (const entry of part.priorReturns ?? []) {
    if (!positive(entry?.return?.quantity)) changed();
    if (entry.return.lineId === line.skuId) prior += entry.return.quantity;
  }
  const required = prior + n.units;
  if (!positive(required) || required > line.quantity * line.packQuantity)
    changed();
  let delivered = 0;
  let sent = 0;
  for (const parcel of part.shipments ??
    (part.shipment ? [part.shipment] : [])) {
    const event = parcel.events.at(-1);
    const packs =
      parcel.packs === undefined ? line.quantity : parcel.packs[index];
    if (
      !event ||
      event.stage !== parcel.stage ||
      !Number.isSafeInteger(packs) ||
      packs < 0 ||
      (sent += packs) > line.quantity
    )
      changed();
    if (
      event.stage === "delivered" &&
      !parcel.receiptReview &&
      Date.parse(event.at) <= at
    )
      delivered += packs * line.packQuantity;
  }
  const notices = firstNotices(part, line.offerId, prior, n.units, opened);
  const deadline = Math.min(...notices.map((item) => holdDeadline(item.at)));
  return { line, opened, deadline, possessed: delivered >= required };
}

export function readReturnScan(s, order, part, lines) {
  const n = part.returnNotice;
  const round = roundOf(part);
  const event = s.db
    .prepare(
      "SELECT * FROM test_return_scans WHERE order_id=? AND seller=? AND round=?",
    )
    .get(order, part.sellerId, round);
  const enabled = s.testReturnScans?.scope === "isolated-return-scan-v1";
  if (!event && (!n || !enabled)) return {};
  const now = s.now();
  if (
    event &&
    (!n ||
      event.company !== part.company ||
      event.offer !== n.offerId ||
      event.units !== n.units ||
      event.opened !== Date.parse(n.requestedAt) ||
      event.scanned > now)
  )
    changed();
  const at = event?.scanned ?? null;
  const facts = handInFacts(part, lines, at ?? now);
  // An old observation may predate the possession rule, or a correction
  // may have moved the delivery. Keep the evidence and surface the conflict.
  const blocked =
    at !== null
      ? null
      : now >= facts.deadline
        ? "review"
        : !facts.possessed
          ? "possession"
          : null;
  return {
    testReturnScan: {
      round,
      at,
      ...(blocked && { blocked }),
      ...(at !== null &&
        (!facts.possessed || at >= facts.deadline) && { review: true }),
    },
  };
}

export function installReturnScans(s) {
  if (s.checkoutPolicy !== "separate" || !s.testMailbox || !s.testFees)
    fail("TEST_SCOPE_REQUIRED", 409);
  function scan(token, order, input) {
    return s.tx(() => {
      const actor = s.require(token, "admin");
      if (
        !input ||
        Object.keys(input).sort().join(",") !== "round,sellerId" ||
        typeof input.sellerId !== "string" ||
        !positive(input.round)
      )
        fail("INVALID_RETURN_SCAN", 422);
      const { sellerId, round } = input;
      if (actor.seller === sellerId) fail("INDEPENDENT_REVIEW_REQUIRED", 403);
      const {
        portions: [part],
        lines,
        cancellationRequested,
        payment,
      } = s.reviewPortion(token, order, sellerId);
      if (
        !part?.returnNotice ||
        !part.testReturnScan ||
        round !== roundOf(part) ||
        !s.db
          .prepare(
            "SELECT 1 FROM sellers WHERE id=? AND company=? AND state='approved'",
          )
          .get(sellerId, part.company)
      )
        changed();
      if (part.testReturnScan.at !== null) return part.testReturnScan;
      if (
        part.returnReview ||
        part.references.return ||
        part.references.credit ||
        cancellationRequested ||
        payment.status !== "succeeded" ||
        ["cancelled", "reservation_rejected"].includes(part.state)
      )
        changed();
      const n = part.returnNotice;
      const at = s.now();
      const { possessed, deadline, opened } = handInFacts(part, lines, at);
      if (at >= deadline) fail("RETURN_SCAN_REVIEW_REQUIRED", 409);
      if (!possessed) fail("RETURN_POSSESSION_REQUIRED", 409);
      s.db
        .prepare("INSERT INTO test_return_scans VALUES(?,?,?,?,?,?,?,?,?)")
        .run(
          order,
          sellerId,
          part.company,
          round,
          n.offerId,
          n.units,
          opened,
          at,
          actor.user,
        );
      s.audit(actor.user, "test-return-scan", order, { sellerId, round });
      return { round, at };
    });
  }
  return Object.freeze({ scope: "isolated-return-scan-v1", scan });
}
