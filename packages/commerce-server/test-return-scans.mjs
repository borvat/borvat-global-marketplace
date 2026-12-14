/** Local carrier hand-in for the merchant exercise. A scan is evidence that a
 * ticket is in transit. It neither books a refund nor restocks the warehouse. */
import { fail } from "./commerce-errors.mjs";
import { roundOf, changed } from "./return-series.mjs";
export function installReturnScans(s) {
  if (s.checkoutPolicy !== "separate" || !s.testMailbox || !s.testFees)
    fail("TEST_SCOPE_REQUIRED", 409);
  s.db.exec(`CREATE TABLE IF NOT EXISTS test_return_scans(
 order_id TEXT NOT NULL,seller TEXT NOT NULL,company TEXT NOT NULL,
 round INTEGER NOT NULL CHECK(round>0),offer TEXT NOT NULL,units INTEGER NOT NULL CHECK(units>0),
 opened INTEGER NOT NULL,scanned INTEGER NOT NULL CHECK(scanned>=opened),actor TEXT NOT NULL REFERENCES users(id),
 PRIMARY KEY(order_id,seller,round), FOREIGN KEY(order_id,seller) REFERENCES portions(order_id,seller))`);
  const get = s.db.prepare(
    "SELECT * FROM test_return_scans WHERE order_id=? AND seller=? AND round=?",
  );
  function view(order, part) {
    const n = part.returnNotice;
    if (!n) return {};
    const round = roundOf(part);
    const event = get.get(order, part.sellerId, round);
    if (
      event &&
      (event.company !== part.company ||
        event.offer !== n.offerId ||
        event.units !== n.units ||
        event.opened !== Date.parse(n.requestedAt) ||
        event.scanned > s.now())
    )
      changed();
    return { testReturnScan: { round, at: event?.scanned ?? null } };
  }
  function scan(token, order, input) {
    return s.tx(() => {
      const actor = s.require(token, "admin");
      if (
        !input ||
        Object.keys(input).sort().join(",") !== "round,sellerId" ||
        typeof input.sellerId !== "string" ||
        !Number.isSafeInteger(input.round) ||
        input.round <= 0
      )
        fail("INVALID_RETURN_SCAN", 422);
      const { sellerId, round } = input;
      if (actor.seller === sellerId) fail("INDEPENDENT_REVIEW_REQUIRED", 403);
      const part = s
        .order(token, order)
        .portions.find((p) => p.sellerId === sellerId);
      if (
        !part?.returnNotice ||
        !part.testReturnScan ||
        round !== roundOf(part)
      )
        changed();
      if (part.testReturnScan.at !== null) return part.testReturnScan;
      if (
        part.returnReview ||
        part.references.return ||
        part.references.credit ||
        ["cancelled", "reservation_rejected"].includes(part.state)
      )
        changed();
      const n = part.returnNotice;
      const at = s.now();
      const opened = Date.parse(n.requestedAt);
      if (!Number.isSafeInteger(opened) || at < opened) changed();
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
  return { scope: "isolated-return-scan-v1", view, scan };
}
