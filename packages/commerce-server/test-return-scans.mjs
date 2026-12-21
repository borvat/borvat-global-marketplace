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
 CREATE TABLE IF NOT EXISTS test_return_bindings(
  ticket TEXT PRIMARY KEY NOT NULL,order_id TEXT NOT NULL,seller TEXT NOT NULL,company TEXT NOT NULL,
  round INTEGER NOT NULL CHECK(round>0),offer TEXT NOT NULL,sku TEXT NOT NULL,pack INTEGER NOT NULL CHECK(pack>0),
  quantity INTEGER NOT NULL CHECK(quantity>0),units INTEGER NOT NULL CHECK(units>0 AND units<=quantity*pack),
  opened INTEGER NOT NULL,bound INTEGER NOT NULL CHECK(bound>=opened),
  actor TEXT NOT NULL REFERENCES users(id),UNIQUE(order_id,seller,round), UNIQUE(ticket,seller),
  FOREIGN KEY(order_id,seller) REFERENCES portions(order_id,seller));
 CREATE TABLE IF NOT EXISTS test_return_carrier_events(
  ticket TEXT PRIMARY KEY NOT NULL,seller TEXT NOT NULL,event TEXT NOT NULL,
  occurred INTEGER NOT NULL,reported INTEGER NOT NULL CHECK(reported>=occurred),
  disposition TEXT NOT NULL CHECK(disposition IN ('transit','review')), UNIQUE(seller,event),
  FOREIGN KEY(ticket,seller) REFERENCES test_return_bindings(ticket,seller));
 CREATE TRIGGER IF NOT EXISTS return_binding_replace BEFORE INSERT ON test_return_bindings
 WHEN EXISTS(SELECT 1 FROM test_return_bindings WHERE ticket=NEW.ticket
   OR (order_id=NEW.order_id AND seller=NEW.seller AND round=NEW.round))
   OR EXISTS(SELECT 1 FROM test_return_scans WHERE order_id=NEW.order_id AND seller=NEW.seller AND round=NEW.round)
 BEGIN SELECT RAISE(ABORT,'RETURN_SCAN_IMMUTABLE'); END;
 CREATE TRIGGER IF NOT EXISTS return_scan_conflict BEFORE INSERT ON test_return_scans
 WHEN EXISTS(SELECT 1 FROM test_return_bindings WHERE order_id=NEW.order_id AND seller=NEW.seller AND round=NEW.round)
 BEGIN SELECT RAISE(ABORT,'RETURN_SCAN_IMMUTABLE'); END;
 CREATE TRIGGER IF NOT EXISTS return_carrier_replace BEFORE INSERT ON test_return_carrier_events
 WHEN EXISTS(SELECT 1 FROM test_return_carrier_events WHERE ticket=NEW.ticket OR (seller=NEW.seller AND event=NEW.event))
 BEGIN SELECT RAISE(ABORT,'RETURN_SCAN_IMMUTABLE'); END;
 ${["test_return_bindings", "test_return_carrier_events"]
   .flatMap((table) =>
     ["UPDATE", "DELETE"].map(
       (verb) => `CREATE TRIGGER IF NOT EXISTS ${table}_no_${verb}
 BEFORE ${verb} ON ${table}
 BEGIN SELECT RAISE(ABORT,'RETURN_SCAN_IMMUTABLE'); END;`,
     ),
   )
   .join("\n")}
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

export function verifyTicket(ticket, part, lines, at) {
  const n = part.returnNotice;
  const facts = handInFacts(part, lines, at);
  const { line, opened } = facts;
  if (
    ticket.round !== roundOf(part) ||
    ticket.seller !== part.sellerId ||
    ticket.company !== part.company ||
    ticket.opened !== opened ||
    ticket.sku !== line.skuId ||
    ticket.pack !== line.packQuantity ||
    ticket.quantity !== line.quantity ||
    ticket.offer !== n.offerId ||
    ticket.units !== n.units ||
    ticket.bound > at ||
    ticket.bound < opened
  )
    changed();
  return facts;
}

function readBoundProof(ticket, part, lines, now) {
  const { occurred: at, reported: reportedAt, round } = ticket;
  if (
    reportedAt > now ||
    (at !== null && (at > reportedAt || !positive(reportedAt)))
  )
    changed();
  const { possessed, deadline } = verifyTicket(ticket, part, lines, at ?? now);
  if (at === null) return { round, at, blocked: "carrier" };
  // A late first report, even one whose physical time was earlier, needs a
  // separate reconciliation. Retain the original observation on retries.
  const review =
    ticket.disposition === "review" || !possessed || reportedAt >= deadline;
  return {
    round,
    at,
    reportedAt,
    source: "carrier",
    ...(review && { review: true }),
  };
}

// Read the evidence log once for all rounds. Do not copy observations into
// the financial command chain or move an old timestamp to a new request.
export function readReturnScan(s, order, part, lines) {
  const round = roundOf(part);
  const now = s.now();
  const byRound = new Map();
  for (const [source, rows] of [
    [
      "manual",
      s.db
        .prepare(
          "SELECT * FROM test_return_scans WHERE order_id=? AND seller=?",
        )
        .all(order, part.sellerId),
    ],
    [
      "carrier",
      s.db
        .prepare(
          `SELECT b.*,e.occurred,e.reported,e.disposition FROM test_return_bindings b
       LEFT JOIN test_return_carrier_events e USING(ticket,seller)
       WHERE b.order_id=? AND b.seller=?`,
        )
        .all(order, part.sellerId),
    ],
  ]) {
    for (const record of rows) {
      if (
        !positive(record.round) ||
        record.round > round ||
        byRound.has(record.round)
      )
        changed();
      byRound.set(record.round, { source, record });
    }
  }
  const priorHandIns = [];
  for (const [index, entry] of (part.priorReturns ?? []).entries()) {
    const earlier = byRound.get(index + 1);
    if (!earlier) continue;
    const { source, record: r } = earlier;
    const n = entry.notice;
    const line = lines.find(
      (l) => l.sellerId === part.sellerId && l.offerId === n?.offerId,
    );
    if (
      !n ||
      !line ||
      line.company !== part.company ||
      n.sellerId !== part.sellerId ||
      r.company !== part.company ||
      r.offer !== n.offerId ||
      r.opened !== Date.parse(n.requestedAt) ||
      r.units !== n.units ||
      r.units !== entry.return?.quantity ||
      entry.return.lineId !== line.skuId
    )
      changed();
    const carrier = source === "carrier";
    if (
      carrier &&
      (r.bound < r.opened ||
        r.sku !== line.skuId ||
        r.pack !== line.packQuantity ||
        r.quantity !== line.quantity)
    )
      changed();
    const at = carrier ? r.occurred : r.scanned;
    if (carrier && at === null) continue; // a reference alone proves no hand-in
    if (
      !positive(at) ||
      at < r.opened ||
      at > now ||
      (carrier &&
        (r.bound > at ||
          !positive(r.reported) ||
          r.reported < at ||
          r.reported > now))
    )
      changed();
    priorHandIns.push({
      round: r.round,
      at,
      ...(carrier && { reportedAt: r.reported, source }),
    });
  }
  const current = byRound.get(round);
  const event = current?.source === "manual" ? current.record : null;
  const ticket = current?.source === "carrier" ? current.record : null;
  const enabled = s.testReturnScans?.scope === "isolated-return-scan-v1";
  return {
    ...(priorHandIns.length > 0 && { priorHandIns }),
    ...currentScan(event, ticket, part, lines, now, enabled),
  };
}

function currentScan(event, ticket, part, lines, now, enabled) {
  const n = part.returnNotice;
  const round = roundOf(part);
  if (ticket) {
    if (event || !n) changed();
    return { testReturnScan: readBoundProof(ticket, part, lines, now) };
  }

  if (!event && (!n || !enabled)) return {};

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
      if (part.testReturnScan.blocked === "carrier")
        fail("RETURN_CARRIER_ASSIGNED", 409);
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
