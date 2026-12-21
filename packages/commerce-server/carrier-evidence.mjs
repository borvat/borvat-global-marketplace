/** Additive storage only in the isolated test order database.
 * Each accepted scan is immutable. A missing pickup may delay application.
 * Corrections reference the currently effective delivery, never rewrite it.
 */
// Reject accidental edits from maintenance code. These SQLite triggers
// are not a security boundary against an owner of the database file.
const protectEvidence = ["scans", "applied", "decisions"]
  .flatMap((table) =>
    ["UPDATE", "DELETE"].map(
      (op) => `CREATE TRIGGER IF NOT EXISTS test_carrier_${table}_no_${op}
      BEFORE ${op} ON test_carrier_${table}
      BEGIN SELECT RAISE(ABORT,'CARRIER_APPEND_ONLY'); END;`,
    ),
  )
  .join("\n");

export const carrierTables = `
 CREATE TABLE IF NOT EXISTS test_carrier_scans(
   seq INTEGER PRIMARY KEY,
   order_id TEXT NOT NULL, seller TEXT NOT NULL, company TEXT NOT NULL,
   parcel TEXT NOT NULL, event TEXT NOT NULL,
   kind TEXT NOT NULL CHECK(kind IN ('home','ready','collection','correction')),
   occurred INTEGER NOT NULL, reported INTEGER NOT NULL CHECK(reported >= occurred),
   corrects TEXT, CHECK ((kind='correction')=(corrects IS NOT NULL)),
   UNIQUE(seller,event),
   FOREIGN KEY(order_id,seller) REFERENCES portions(order_id,seller),
   FOREIGN KEY(seller,corrects) REFERENCES test_carrier_scans(seller,event));
 CREATE UNIQUE INDEX IF NOT EXISTS test_scan_kind ON test_carrier_scans(parcel,kind='ready')
   WHERE corrects IS NULL;
 CREATE INDEX IF NOT EXISTS test_scan_scope ON test_carrier_scans(order_id,seller,parcel,seq);
 CREATE INDEX IF NOT EXISTS test_scan_revisions ON test_carrier_scans(parcel,seq) WHERE corrects IS NOT NULL;
 CREATE TABLE IF NOT EXISTS test_carrier_applied(
   parcel TEXT NOT NULL, version INTEGER NOT NULL, scan INTEGER NOT NULL UNIQUE REFERENCES test_carrier_scans(seq),
   PRIMARY KEY(parcel,version), FOREIGN KEY(parcel,version) REFERENCES parcel_events(parcel,version));
 CREATE TABLE IF NOT EXISTS test_carrier_decisions(
   scan INTEGER PRIMARY KEY REFERENCES test_carrier_scans(seq),
   verdict TEXT NOT NULL CHECK(verdict IN ('approve','keep')),
   actor TEXT NOT NULL REFERENCES users(id), decided INTEGER NOT NULL);
 ${protectEvidence}
 -- SQLite REPLACE can silently delete a conflicting row without firing the
 -- DELETE trigger. Reject collisions on every unique key before insertion.
 CREATE TRIGGER IF NOT EXISTS test_carrier_scans_no_replace
 BEFORE INSERT ON test_carrier_scans
 WHEN EXISTS(SELECT 1 FROM test_carrier_scans WHERE seq=NEW.seq
   OR (seller=NEW.seller AND event=NEW.event)
   OR (NEW.corrects IS NULL AND corrects IS NULL AND parcel=NEW.parcel AND (kind='ready')=(NEW.kind='ready')))
 BEGIN SELECT RAISE(ABORT,'CARRIER_APPEND_ONLY'); END;
 CREATE TRIGGER IF NOT EXISTS test_carrier_applied_no_replace
 BEFORE INSERT ON test_carrier_applied
 WHEN EXISTS(SELECT 1 FROM test_carrier_applied WHERE scan=NEW.scan OR (parcel=NEW.parcel AND version=NEW.version))
 BEGIN SELECT RAISE(ABORT,'CARRIER_APPEND_ONLY'); END;
 CREATE TRIGGER IF NOT EXISTS test_carrier_decisions_no_replace
 BEFORE INSERT ON test_carrier_decisions
 WHEN EXISTS(SELECT 1 FROM test_carrier_decisions WHERE scan=NEW.scan)
 BEGIN SELECT RAISE(ABORT,'CARRIER_APPEND_ONLY'); END;
`;

// The log version spans parcels. Only a separate, accepted decision can
// change the effective clock. The same projection backs previously saved
// reviews, order timelines and seller statements. Receipt order can differ
// from report order when the two collection-point scans arrive in reverse.
export const parcelHistory = `(
  SELECT p.*,h.parcel AS proof,h.handed_at,
    a.scan,o.kind AS method,o.event AS original,o.occurred AS original_at,
    o.company AS scan_company,o.reported AS original_report,
    c.seq AS revision,coalesce(c.event,o.event) AS effective,
    coalesce(c.occurred,o.occurred,h.handed_at,p.recorded_at) AS occurred_at,
    coalesce(c.reported,o.reported,p.recorded_at) AS reported_at
  FROM parcel_events p
  LEFT JOIN test_late_handovers h USING(order_id,seller,version)
  LEFT JOIN test_carrier_applied a ON a.parcel=p.parcel AND a.version=p.version
  LEFT JOIN test_carrier_scans o ON o.seq=a.scan AND o.parcel=p.parcel AND o.order_id=p.order_id
     AND o.seller=p.seller AND o.corrects IS NULL
  LEFT JOIN test_carrier_scans c ON c.seq=(
    SELECT r.seq FROM test_carrier_scans r
    JOIN test_carrier_decisions d ON d.scan=r.seq AND d.verdict='approve'
    WHERE r.parcel=o.parcel AND r.corrects IS NOT NULL AND o.kind IN ('home','collection')
      AND r.seller=o.seller AND r.company=o.company AND r.order_id=o.order_id
    ORDER BY r.seq DESC LIMIT 1
  )
)`;

const scanState = `SELECT s.order_id,s.parcel,s.company,s.corrects,s.reported,a.scan,d.verdict
    FROM test_carrier_scans s LEFT JOIN test_carrier_applied a ON a.scan=s.seq
    LEFT JOIN test_carrier_decisions d ON d.scan=s.seq`;
export function carrierState(db, order, seller) {
  return stateForRows(
    db
      .prepare(`${scanState} WHERE s.order_id=? AND s.seller=? ORDER BY s.seq`)
      .all(order, seller),
  );
}
export function batchCarrierStates(db, seller, batch) {
  const rows = db
    .prepare(
      `${scanState}
   WHERE s.seller=? AND s.order_id IN (SELECT value FROM json_each(?))
   ORDER BY s.order_id,s.seq`,
    )
    .all(seller, batch);
  const states = new Map();
  for (const [id, items] of Map.groupBy(rows, (row) => row.order_id))
    states.set(id, stateForRows(items));
  return states;
}
function stateForRows(rows) {
  const state = new Map();
  for (const row of rows) {
    const current = state.get(row.parcel) ?? { company: row.company };
    if (row.corrects && !row.verdict) current.review = row.reported;
    if (!row.corrects && !row.scan) current.waiting = true;
    state.set(row.parcel, current);
  }
  return state;
}
