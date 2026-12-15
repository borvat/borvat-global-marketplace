/** Lab-only statement journal in the separate provider database. Every posting
 * shares a SQLite commit with the underlying simulator operation. */
import { fail } from "../../../packages/commerce-server/commerce-errors.mjs";
const bad = () => fail("INVALID_TEST_STATEMENT", 409);
export function dayJournal(db, clock) {
  db.function("test_posting_time", clock);
  db.exec(`
  CREATE TABLE IF NOT EXISTS lab_postings (
   reference TEXT PRIMARY KEY, payment TEXT NOT NULL, order_id TEXT NOT NULL,
   kind TEXT NOT NULL CHECK(kind IN ('capture','refund')),currency TEXT NOT NULL,
   amount INTEGER NOT NULL CHECK(amount>0),fee INTEGER NOT NULL CHECK(fee>=0),
   posted INTEGER NOT NULL,binding TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS posting_day ON lab_postings(posted,reference);
  CREATE TRIGGER IF NOT EXISTS daily_capture AFTER UPDATE ON simulation
   WHEN NEW.scope='intents' AND json_extract(OLD.value,'$.status')='pending'
    AND json_extract(NEW.value,'$.status')='succeeded' BEGIN
   INSERT INTO lab_postings VALUES(NEW.binding,NEW.binding,json_extract(NEW.value,'$.orderId'),'capture',
   json_extract(NEW.value,'$.currency'),json_extract(NEW.value,'$.amountCents'),25,test_posting_time(),NEW.binding);
  END;
  CREATE TRIGGER IF NOT EXISTS daily_refund AFTER INSERT ON simulation
   WHEN NEW.scope='refunds' BEGIN
   INSERT INTO lab_postings VALUES(json_extract(NEW.value,'$.refundReference'),json_extract(NEW.value,'$.reference'),
   json_extract(NEW.value,'$.orderId'),'refund',json_extract(NEW.value,'$.currency'),json_extract(NEW.value,'$.amountCents'),0,
   test_posting_time(),NEW.binding);
  END;
 `);
  const lines =
    db.prepare(`SELECT p.*,s.value FROM lab_postings p LEFT JOIN simulation s ON
  s.scope=CASE WHEN kind='capture' THEN 'intents' ELSE 'refunds' END AND s.binding=p.binding
  WHERE posted>=? AND posted<? ORDER BY posted,p.rowid LIMIT 501`);
  return ({ start, end }) =>
    lines.all(start, end).map((x) => {
      const r = JSON.parse(x.value);
      if (
        !r ||
        r.orderId !== x.order_id ||
        r.reference !== x.payment ||
        r.amountCents !== x.amount ||
        r.currency !== x.currency ||
        (x.kind === "capture"
          ? !["succeeded", "refunded"].includes(r.status)
          : r.status !== "refunded" ||
            r.idempotencyKey !== x.binding ||
            r.refundReference !== x.reference)
      )
        bad();
      return {
        kind: x.kind,
        orderId: x.order_id,
        reference: x.reference,
        payment: x.payment,
        currency: x.currency,
        at: x.posted,
        amountCents: x.amount,
        feeCents: x.fee,
      };
    });
}
