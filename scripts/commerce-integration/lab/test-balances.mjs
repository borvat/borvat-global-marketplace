/** A closed, synthetic two-shop account extract. This provider-side code
 * records observations, never sends a payout or takes an amount from an operator.
 * A balance belongs to one test charge on one separately checked-out order. */
import { hash, canonical } from "../../../packages/commerce-server/store.mjs";
import { refundKey } from "../../../packages/commerce-server/refunds.mjs";
import { fail } from "../../../packages/commerce-server/commerce-errors.mjs";

const invalid = () => fail("TEST_BALANCE_UNAVAILABLE", 409);
const conflict = () => fail("TEST_BALANCE_CHANGED", 409);
const orderKey = (row, round) =>
  hash(
    canonical([
      row.company,
      "borvat-test",
      "provider-refund",
      refundKey(row.order_id, row.seller, round),
    ]),
  );
const rows = [
  ["A", "demo-a", "company-demo-a", 6995],
  ["B", "demo-b", "company-demo-b", 8985],
];
// Fixed, independent test-provider observations. Already posted elsewhere in
// this exercise. Neither the shop nor the operator can initiate transfers.
const outgoing = { kind: "payout", ref: "LAB-OUT-A-01", amount: -6000 };
const inputs = [
  { kind: "extract", ref: "LAB-IN-A-01", amount: 5999 },
  { kind: "supplement", ref: "LAB-IN-A-02", amount: 1 },
  { kind: "review", ref: "LAB-CHECK-A", amount: 0 },
];
const schema =
  `
 CREATE TABLE IF NOT EXISTS bank_charges(
   account TEXT PRIMARY KEY CHECK(account IN ('A','B')), order_id TEXT UNIQUE NOT NULL,
   seller TEXT UNIQUE NOT NULL, company TEXT UNIQUE NOT NULL, charge TEXT UNIQUE NOT NULL,
   amount INTEGER NOT NULL CHECK(amount>0)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS bank_lines(
   seq INTEGER PRIMARY KEY, account TEXT NOT NULL REFERENCES bank_charges(account),
   kind TEXT NOT NULL CHECK(kind IN('payout','hold','extract','supplement','review','refund')),
   ref TEXT NOT NULL UNIQUE, amount INTEGER NOT NULL, actor TEXT NOT NULL, stamp INTEGER NOT NULL,
   command TEXT, UNIQUE(account,kind,command)
 ) STRICT;` +
  ["bank_charges", "bank_lines"]
    .flatMap((name) =>
      ["UPDATE", "DELETE"].map(
        (op) =>
          "CREATE TRIGGER IF NOT EXISTS immutable_" +
          name +
          "_" +
          op +
          " BEFORE " +
          op +
          " ON " +
          name +
          " BEGIN SELECT RAISE(ABORT, 'immutable test statement'); END;",
      ),
    )
    .join("");

export function privateBalances(db, registry, now) {
  db.exec(schema);
  const accounts = () =>
    db
      .prepare("SELECT * FROM bank_charges ORDER BY account")
      .all()
      .map((r) => ({ ...r }));
  const entries = (a) =>
    db
      .prepare("SELECT * FROM bank_lines WHERE account=? ORDER BY seq")
      .all(a)
      .map((r) => ({ ...r }));
  const add = (
    account,
    { kind, ref, amount },
    actor = "simulator",
    command = null,
  ) => {
    db.prepare(
      "INSERT INTO bank_lines(account,kind,ref,amount,actor,stamp,command) VALUES (?,?,?,?,?,?,?)",
    ).run(account, kind, ref, amount, actor, now(), command);
  };
  function check(row) {
    const i = registry.intents.get(row.charge);
    if (
      !i ||
      i.orderId !== row.order_id ||
      i.reference !== row.charge ||
      i.amountCents !== row.amount ||
      i.currency !== "EUR" ||
      !["succeeded", "refunded"].includes(i.status)
    )
      invalid();
    return i;
  }
  // Only trusted seed code supplies these two fully captured sale references.
  function observe(seeds) {
    return registry.transaction(() => {
      if (accounts().length || seeds.length !== 2) invalid();
      for (const [n, [account, seller, company, amount]] of rows.entries()) {
        const { id, portions, payment, totalCents } = seeds[n];
        if (
          portions.length !== 1 ||
          portions[0].sellerId !== seller ||
          portions[0].company !== company ||
          payment.mode !== "provider:simulated" ||
          payment.status !== "succeeded" ||
          totalCents !== amount
        )
          invalid();
        const intent = check({
          order_id: id,
          charge: payment.reference,
          amount,
        });
        if (intent.refundedCents || intent.status !== "succeeded") invalid();
        db.prepare("INSERT INTO bank_charges VALUES (?,?,?,?,?,?)").run(
          account,
          id,
          seller,
          company,
          payment.reference,
          amount,
        );
      }
      add("A", outgoing);
    });
  }
  function read(row) {
    const i = check(row);
    const lines = entries(row.account);
    const debits = lines.filter((x) => x.kind === "refund");
    const sum = debits.reduce((n, x) => n - x.amount, 0);
    if (
      !Number.isSafeInteger(sum) ||
      sum !== (i.refundedCents ?? 0) ||
      sum > row.amount ||
      (i.status === "refunded") !== (sum === row.amount)
    )
      invalid();
    for (const [n, line] of debits.entries()) {
      const proof = registry.refunds.get(line.command);
      if (
        !proof ||
        proof.reference !== row.charge ||
        proof.orderId !== row.order_id ||
        proof.amountCents !== -line.amount ||
        proof.currency !== "EUR" ||
        line.amount >= 0 ||
        proof.refundReference !== line.ref ||
        proof.idempotencyKey !== line.command ||
        proof.status !== "refunded" ||
        line.command !== orderKey(row, n + 1)
      )
        invalid();
    }
    const balance = lines.reduce((a, b) => a + b.amount, row.amount);
    if (!Number.isSafeInteger(balance) || balance < 0) invalid();
    return { row, lines, debits, balance };
  }
  function snapshot() {
    const source = accounts();
    if (source.length !== 2) invalid();
    for (const [n, v] of rows.entries()) {
      const r = source[n];
      if (
        canonical([r.account, r.seller, r.company, r.amount]) !== canonical(v)
      )
        invalid();
    }
    const [primary, other] = source.map(read);
    const { row, lines, debits, balance } = primary;
    const key = orderKey(row, 1);
    if (
      !lines.length ||
      lines.length > 6 ||
      debits.length > 1 ||
      other.lines.length !== other.debits.length
    )
      invalid();
    const expected = [
      outgoing,
      { kind: "hold", ref: "LAB-HELD-A-01", amount: 0 },
      ...inputs,
    ];
    for (const [i, line] of lines.entries()) {
      const target = expected[i];
      if (
        i < 5 &&
        (line.kind !== target.kind ||
          line.amount !== target.amount ||
          line.ref !== target.ref)
      )
        invalid();
      if (
        (i < 2 || i === 5) !== (line.actor === "simulator") ||
        line.command !== (i ? key : null)
      )
        invalid();
      if (i === 3 && line.actor !== lines[2].actor) invalid();
      if (i === 4 && line.actor === lines[2].actor) invalid();
      if (
        i === 5 &&
        (line.kind !== "refund" || -line.amount !== row.amount || balance !== 0)
      )
        invalid();
    }
    if (
      debits.length !== (lines.length === 6 ? 1 : 0) ||
      !!registry.refunds.get(key) !== !!debits.length
    )
      invalid();
    const phase = lines.length - 2;
    return {
      primary,
      other,
      key,
      phase,
      revision: hash(canonical([primary, other])),
    };
  }

  // Called under the same SQLite transaction as the simulated provider refund.
  // Any failure rolls back the debit, provider receipt and intent update together.
  function post(proof) {
    const { primary, other, key, phase } = snapshot();
    const match = [primary, other].find(
      (x) =>
        x.row.charge === proof.reference || x.row.order_id === proof.orderId,
    );
    if (!match) return true; // A separate, unbound sale continues on the ordinary lab simulator.
    const { row, debits, balance } = match;
    const { orderId, reference, amountCents, idempotencyKey, refundReference } =
      proof;
    if (
      reference !== row.charge ||
      orderId !== row.order_id ||
      idempotencyKey !== orderKey(row, debits.length + 1)
    )
      invalid();
    if (match === primary) {
      if (amountCents !== row.amount || idempotencyKey !== key) invalid();
      if (phase === -1) {
        if (balance >= amountCents) invalid();
        add(
          "A",
          { kind: "hold", ref: "LAB-HELD-A-01", amount: 0 },
          "simulator",
          key,
        );
      }
      if (phase !== 3) return false;
    }
    if (balance < amountCents) invalid();
    add(
      row.account,
      { kind: "refund", ref: refundReference, amount: -amountCents },
      "simulator",
      idempotencyKey,
    );
    return true;
  }
  function held(id) {
    const { key, phase } = snapshot();
    return id === key && phase >= 0 && phase < 3;
  }
  function record(actor, { revision, step }) {
    return registry.transaction(() => {
      const { primary, phase, key, revision: current } = snapshot();
      if (revision !== current || !inputs[phase] || inputs[phase].kind !== step)
        conflict();
      const owner = primary.lines[2]?.actor;
      if (phase === 1 && actor !== owner) fail("TEST_OBSERVER_REQUIRED", 403);
      if (phase === 2 && actor === owner)
        fail("INDEPENDENT_REVIEW_REQUIRED", 403);
      if (phase === 2 && primary.balance !== primary.row.amount) invalid();
      add("A", inputs[phase], actor, key);
      snapshot();
    });
  }
  return { observe, snapshot, record, post, held };
}
