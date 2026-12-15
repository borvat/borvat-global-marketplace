/** Two synthetic document sources in the separate lab accounting simulator.
 * Returned identity, seller, total and prior invoice are immutable. There is
 * no supplier API, valid tax number, PDF or actual authorization here. */
import assert from "node:assert/strict";
export const testDocumentSchema = `
 CREATE TABLE IF NOT EXISTS synthetic_documents(
   company TEXT NOT NULL, seller TEXT NOT NULL, order_id TEXT NOT NULL, route TEXT NOT NULL,
   version INTEGER NOT NULL, effect TEXT NOT NULL, document TEXT NOT NULL, amount INTEGER NOT NULL, command TEXT NOT NULL,
   PRIMARY KEY(company,order_id,effect), UNIQUE(company,document), UNIQUE(company,command));
`;
export function simulatedDocument(
  db,
  { company, payload, operation, commandId, amount, documentClock },
) {
  const { invoiceSource: source, sellerId, orderId } = payload;
  assert.ok(
    source &&
      source.company === company &&
      source.order === orderId &&
      source.seller === sellerId,
  );
  assert.ok(
    ["seller", "delegated"].includes(source.route) &&
      Number.isSafeInteger(source.version) &&
      source.version >= (source.route === "delegated" ? 1 : 0),
  );
  assert.ok(Number.isSafeInteger(amount) && amount > 0);
  const correction = operation === "credit";
  if (correction) {
    const original = db
      .prepare(
        "SELECT * FROM synthetic_documents WHERE company=? AND order_id=? AND effect='invoice'",
      )
      .get(company, orderId);
    assert.ok(
      original &&
        original.seller === sellerId &&
        original.route === source.route &&
        original.version === source.version &&
        original.document === payload.references.invoice.reference,
    );
    assert.deepEqual(payload.references.invoice.testIssuer, source);
  }
  // Test the same admission contract for an ERP-supplied reference and the
  // delegated test register. Keep the original route across every credit.
  const effect = correction
    ? "credit-" + (payload.returnRound ?? 1)
    : "invoice";
  const prefix =
    source.route === "delegated" ? "TEST-ACCOUNTING" : "TEST-SELLER-ERP";
  const reference =
    prefix + "-" + (correction ? "CR" : "INV") + "-" + commandId;
  db.prepare("INSERT INTO synthetic_documents VALUES(?,?,?,?,?,?,?,?,?)").run(
    company,
    sellerId,
    orderId,
    source.route,
    source.version,
    effect,
    reference,
    amount,
    commandId,
  );
  // The issuer's observation travels with the durable reply. A later
  // lookup cannot relabel a Sunday issuance as a Monday issuance.
  return {
    reference,
    testIssuer: source,
    ...(!correction && { testIssuedAt: documentClock() }),
  };
}
