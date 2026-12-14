/** Local shipping simulator. Recompute the physical plan from the reservation,
 * compare against the warehouse's own posted receipts, then move one step.
 * The parent transaction adds the command receipt or rolls everything back. */
import { isDeepStrictEqual as same } from "node:util";
export const partialSchema = `
CREATE TABLE IF NOT EXISTS parcels(
 company TEXT NOT NULL, order_id TEXT NOT NULL, sequence INTEGER NOT NULL CHECK(sequence BETWEEN 1 AND 30),
 command TEXT NOT NULL, PRIMARY KEY(company,order_id,sequence), UNIQUE(company,command),
 FOREIGN KEY(company,order_id) REFERENCES moves(company,order_id),
 FOREIGN KEY(company,command) REFERENCES commands(company,command) DEFERRABLE INITIALLY DEFERRED);
`;
function posted(db, company, orderId) {
  return db
    .prepare(
      `SELECT p.sequence,c.result FROM parcels p LEFT JOIN commands c
 ON p.company=c.company AND p.command=c.command WHERE p.company=? AND p.order_id=? ORDER BY p.sequence`,
    )
    .all(company, orderId);
}
function plan(lines, count) {
  if (
    !Number.isSafeInteger(count) ||
    count < 2 ||
    count > 10 ||
    lines.length > 30 ||
    new Set(lines.map((l) => l.skuId)).size !== lines.length ||
    lines.some(
      (l) =>
        l.quantity > 10 || !Number.isSafeInteger(l.quantity * l.packQuantity),
    )
  )
    return;
  let ratio = Math.min(...lines.map((l) => l.quantity));
  while (ratio >= count && lines.some((l) => l.quantity % ratio)) ratio--;
  if (ratio < count) return;
  const remaining = lines.map((l) => l.quantity);
  const result = [];
  let groups = ratio;
  for (let parcel = 1; parcel <= count; parcel++) {
    const bundles = Math.ceil(groups / (count - parcel + 1));
    const packs = remaining.map((n, i) => {
      const used = (n / groups) * bundles;
      remaining[i] -= used;
      return used;
    });
    groups -= bundles;
    for (const step of ["pick", "pack", "ship"])
      result.push({ step, batch: { parcel, parcels: count, packs, bundles } });
  }
  if (!groups && remaining.every((n) => !n)) return result;
}
export function advance(db, company, payload, op, command, stage) {
  const { orderId, batch, lines, references: refs } = payload;
  const rows = posted(db, company, orderId);
  if (!rows.length && !batch)
    return op === "invoice" && !refs.dispatch ? true : false;
  const count = batch?.parcels ?? refs.dispatch?.parcels;
  const expected = plan(lines, count);
  if (!expected || rows.length > expected.length) return false;
  const batches = [];
  for (const [i, row] of rows.entries()) {
    const { step, batch } = expected[i];
    const receipt = JSON.parse(row.result);
    const proof = receipt?.native;
    if (
      row.sequence !== i + 1 ||
      receipt?.status !== "completed" ||
      proof?.step !== step ||
      !same(proof.batch, batch) ||
      !proof.reference ||
      !same(receipt.references, [proof.reference])
    )
      return false;
    const part = (batches[batch.parcel - 1] ??= {});
    part[step] = proof;
  }
  if (
    !same(refs.dispatch, rows.length ? { parcels: count, batches } : undefined)
  )
    return false;
  if (rows.length === expected.length) {
    const last = batches.at(-1);
    return (
      op === "invoice" &&
      !batch &&
      stage === "ship" &&
      same(last.pick, refs.pick) &&
      same(last.pack, refs.pack) &&
      same(refs.ship, {
        ...last.ship,
        deliveries: batches.map((r) => r.ship.reference),
      })
    );
  }
  const next = expected[rows.length];
  if (
    stage !== (rows.length ? "dispatch" : "reserve") ||
    refs.pick ||
    refs.pack ||
    refs.ship ||
    op !== next.step ||
    !same(next.batch, batch)
  )
    return false;
  db.prepare("INSERT INTO parcels VALUES(?,?,?,?)").run(
    company,
    orderId,
    rows.length + 1,
    command,
  );
  db.prepare("UPDATE moves SET stage=? WHERE company=? AND order_id=?").run(
    rows.length + 1 === expected.length ? "ship" : "dispatch",
    company,
    orderId,
  );
  return next;
}
