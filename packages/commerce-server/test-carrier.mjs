/** Deliberately local last-mile contract. No connection to any carrier, no
 * image, name, address or free text, no buyer, shop or amount chosen by API.
 * The signature binds transport freshness to the exact bytes. The event's
 * physical instant is independent of when the carrier attempted delivery.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { fail } from "./commerce-errors.mjs";
import {
  parcelHistory,
  parcelPosition,
  SHIPMENT_CONTRACT,
} from "./test-shipments.mjs";
import { deliveryWeek } from "../markets/settlement.mjs";

const scope = "test-carrier-v1";
const invalid = () => fail("INVALID_CARRIER_EVENT", 422);
const denied = () => fail("INVALID_CARRIER_SIGNATURE", 401);
const conflict = () => fail("CARRIER_SEQUENCE_CONFLICT", 409);
const missing = () => fail("NOT_FOUND", 404);
const id = (v) => typeof v === "string" && /^[a-f0-9]{32}$/.test(v);

function authenticate(bindings, raw, header, now) {
  const match = /^v1\.([a-f0-9]{16})\.(\d{13})\.([a-f0-9]{64})$/.exec(
    header ?? "",
  );
  if (
    !match ||
    !Buffer.isBuffer(raw) ||
    Math.abs(Number(match[2]) - now) > 300000
  )
    denied();
  const binding = bindings.get(match[1]);
  if (!binding) denied();
  const mac = createHmac("sha256", binding.key)
    .update(`${scope}\n${match[1]}\n${match[2]}\n`)
    .update(raw)
    .digest();
  if (!timingSafeEqual(mac, Buffer.from(match[3], "hex"))) denied();
  return binding;
}

function parse(raw, now) {
  if (raw.length > 512) invalid();
  let body;
  try {
    body = JSON.parse(raw.toString("utf8"));
  } catch {
    invalid();
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) invalid();
  const { event, parcel, kind, occurredAt, corrects } = body;
  const canonical = {
    event,
    parcel,
    kind,
    occurredAt,
    ...(kind === "correction" && { corrects }),
  };
  if (
    !id(event) ||
    typeof parcel !== "string" ||
    !/^TEST-[A-F0-9]{14}$/.test(parcel) ||
    !["ready", "home", "collection", "correction"].includes(kind) ||
    !Number.isSafeInteger(occurredAt) ||
    occurredAt <= 0 ||
    occurredAt > now ||
    (kind === "correction" && (!id(corrects) || corrects === event)) ||
    !Buffer.from(JSON.stringify(canonical)).equals(raw)
  )
    invalid();
  return canonical;
}

function timeline(s, parcel, { seller, company }) {
  if (s.receivers[company]?.shipmentContract !== SHIPMENT_CONTRACT) missing();
  const history = s.db
    .prepare(
      `SELECT e.*,p.state FROM ${parcelHistory} e
    JOIN portions p USING(order_id,seller)
    JOIN sellers b ON b.id=p.seller AND b.company=p.company AND b.state='approved'
    WHERE e.parcel=? AND p.seller=? AND p.company=? ORDER BY e.version`,
    )
    .all(parcel, seller, company);
  if (
    !history.length ||
    history.some((p) => p.order_id !== history[0].order_id)
  )
    missing();
  return history;
}

function checkCorrection(s, msg, history) {
  const last = history.at(-1);
  if (
    last.stage !== "delivered" ||
    !last.scan ||
    last.effective !== msg.corrects ||
    msg.occurredAt === last.occurred_at ||
    msg.occurredAt < history.at(-2).occurred_at
  )
    conflict();
  // A buyer cannot have confirmed this very parcel before taking possession.
  const prior = s.db
    .prepare(
      `SELECT 1 FROM review_arrivals a JOIN product_reviews r ON a.review_id=r.id
    WHERE a.parcel=? AND a.version=? AND r.submitted<? LIMIT 1`,
    )
    .get(last.parcel, last.version, msg.occurredAt);
  if (prior) conflict();
}

function insert(s, owner, order, msg, now) {
  const { seller, company } = owner;
  const scan = s.db
    .prepare(
      `INSERT INTO test_carrier_scans
    (order_id,seller,company,parcel,event,kind,occurred,reported,corrects)
    VALUES(?,?,?,?,?,?,?,?,?) RETURNING seq`,
    )
    .get(
      order,
      seller,
      company,
      msg.parcel,
      msg.event,
      msg.kind,
      msg.occurredAt,
      now,
      msg.corrects ?? null,
    );
  s.audit("carrier:test", "test-carrier-observed", order, {
    seller,
    parcel: msg.parcel,
    kind: msg.kind,
    scan: scan.seq,
    occurred: msg.occurredAt,
    reported: now,
  });
  return scan.seq;
}

function publish(s, last, stage, seq, now) {
  const { seller, order_id: order, parcel, units } = last;
  const version = parcelPosition(s, order, seller);
  s.db
    .prepare("INSERT INTO parcel_events VALUES(?,?,?,?,?,?,?,NULL)")
    .run(order, seller, parcel, version, stage, units, now);
  s.db
    .prepare("INSERT INTO test_carrier_applied VALUES(?,?,?)")
    .run(parcel, version, seq);
  s.audit("carrier:test", "test-carrier-applied", order, {
    seller,
    parcel,
    scan: seq,
    version,
    stage,
  });
}

function record(s, owner, msg, now) {
  const { event, parcel, kind, occurredAt, corrects } = msg;
  const history = timeline(s, parcel, owner);
  const last = history.at(-1);
  const order = last.order_id;
  const old = s.db
    .prepare(
      `SELECT s.*, a.version, d.verdict FROM test_carrier_scans s
      LEFT JOIN test_carrier_applied a ON a.scan=s.seq
      LEFT JOIN test_carrier_decisions d ON d.scan=s.seq WHERE s.seller=? AND s.event=?`,
    )
    .get(owner.seller, event);
  if (old) {
    if (
      old.parcel !== parcel ||
      old.kind !== kind ||
      old.occurred !== occurredAt ||
      old.corrects !== (corrects ?? null) ||
      old.company !== owner.company ||
      old.order_id !== order
    ) {
      // Retain a diagnostic without storing the rejected body. No projection changes.
      s.audit("carrier:test", "test-carrier-conflict", order, {
        seller: owner.seller,
        scan: old.seq,
      });
      return { conflict: true };
    }
    const state = old.corrects
      ? (old.verdict ?? "review")
      : old.version
        ? "applied"
        : "waiting";
    return { state, replay: true };
  }
  if (now < last.recorded_at) conflict();
  if (kind === "correction") {
    checkCorrection(s, msg, history);
    if (
      s.db
        .prepare(
          `SELECT 1 FROM test_carrier_scans c LEFT JOIN test_carrier_decisions d ON d.scan=c.seq
      WHERE c.parcel=? AND c.corrects IS NOT NULL AND d.scan IS NULL`,
        )
        .get(parcel)
    )
      conflict();
    if (now < last.reported_at) conflict();
    insert(s, owner, order, msg, now);
    return { state: "review", replay: false };
  }
  if (
    occurredAt < last.occurred_at ||
    !["partially_shipped", "shipped", "invoiced", "receipted"].includes(
      last.state,
    )
  )
    conflict();
  const queued = s.db
    .prepare(
      `SELECT c.* FROM test_carrier_scans c
      LEFT JOIN test_carrier_applied a ON a.scan=c.seq
      WHERE c.parcel=? AND c.kind='collection' AND a.scan IS NULL`,
    )
    .get(parcel);
  if (
    queued &&
    (kind !== "ready" ||
      occurredAt > queued.occurred ||
      now < queued.reported ||
      queued.seller !== owner.seller ||
      queued.order_id !== order ||
      queued.company !== owner.company)
  )
    conflict();
  const waiting = kind === "collection" && last.stage === "out";
  if (
    kind === "home"
      ? !["out", "redelivery"].includes(last.stage)
      : kind === "ready"
        ? last.stage !== "out"
        : !waiting && (last.stage !== "pickup" || last.method !== "ready")
  )
    conflict();
  const seq = insert(s, owner, order, msg, now);
  if (waiting) return { state: "waiting", replay: false };
  publish(s, last, kind === "ready" ? "pickup" : "delivered", seq, now);
  if (queued) publish(s, last, "delivered", queued.seq, now);
  return { state: "applied", replay: false };
}

// This is an in-process dependency of the disposable merchant exercise. Each
// shop has a different in-memory signing key. Never send these to a browser.
export function testCarrier(s, keys) {
  if (
    s.checkoutPolicy !== "separate" ||
    !s.testMailbox ||
    !s.testFees ||
    !Array.isArray(keys) ||
    !keys.length
  )
    fail("TEST_SCOPE_REQUIRED", 409);
  const bindings = new Map();
  for (const { keyId, key, seller, company } of keys) {
    if (
      typeof keyId !== "string" ||
      !/^[a-f0-9]{16}$/.test(keyId) ||
      !Buffer.isBuffer(key) ||
      key.length !== 32 ||
      bindings.has(keyId) ||
      [...bindings.values()].some((b) => b.key.equals(key)) ||
      !s.db
        .prepare(
          "SELECT 1 FROM sellers WHERE id=? AND company=? AND state='approved'",
        )
        .get(seller, company)
    )
      fail("INVALID_TEST_BINDING", 409);
    bindings.set(keyId, { seller, company, key: Buffer.from(key) });
  }
  return Object.freeze({
    scope,
    receive(raw, signature) {
      const now = s.now();
      const owner = authenticate(bindings, raw, signature, now);
      const msg = parse(raw, now);
      const result = s.tx(() => record(s, owner, msg, now));
      if (result.conflict) fail("CARRIER_EVENT_CONFLICT", 409);
      return result;
    },
    pending: (token) => pending(s, token),
    decide: (token, input) => decide(s, token, input),
  });
}

function pending(s, token) {
  s.require(token, "admin");
  const rows = s.db
    .prepare(
      `SELECT c.seq,c.order_id,c.parcel,c.seller,c.company,c.occurred,c.reported,o.occurred AS previous
     FROM test_carrier_scans c
     JOIN sellers b ON b.id=c.seller AND b.company=c.company AND b.state='approved'
     JOIN test_carrier_scans o ON o.seller=c.seller AND o.event=c.corrects
       AND o.company=c.company AND o.parcel=c.parcel AND o.order_id=c.order_id
     LEFT JOIN test_carrier_decisions d ON d.scan=c.seq WHERE c.corrects IS NOT NULL AND d.scan IS NULL
     ORDER BY c.seq LIMIT 51`,
    )
    .all();
  return {
    more: rows.length > 50,
    items: rows.slice(0, 50).map((r) => ({
      scan: r.seq,
      order: r.order_id,
      parcel: r.parcel,
      seller: r.seller,
      company: r.company,
      before: r.previous,
      after: r.occurred,
      reported: r.reported,
      previousDue: deliveryWeek(r.previous).due,
      proposedDue: deliveryWeek(r.occurred).due,
    })),
  };
}

function decide(s, token, input) {
  return s.tx(() => {
    const actor = s.require(token, "admin");
    if (
      !input ||
      Object.keys(input).sort().join(",") !== "scan,verdict" ||
      !Number.isSafeInteger(input.scan) ||
      input.scan <= 0 ||
      !["approve", "keep"].includes(input.verdict)
    )
      invalid();
    const row = s.db
      .prepare(
        `SELECT c.*,d.verdict,d.actor FROM test_carrier_scans c
      LEFT JOIN test_carrier_decisions d ON d.scan=c.seq WHERE c.seq=? AND c.corrects IS NOT NULL`,
      )
      .get(input.scan);
    if (!row) missing();
    if (actor.seller === row.seller) fail("INDEPENDENT_REVIEW_REQUIRED", 403);
    if (row.verdict) {
      if (row.verdict !== input.verdict || row.actor !== actor.user) conflict();
      return { verdict: row.verdict, replay: true };
    }
    const history = timeline(s, row.parcel, row);
    const now = s.now();
    if (row.order_id !== history[0].order_id || now < row.reported) conflict();
    checkCorrection(
      s,
      { corrects: row.corrects, occurredAt: row.occurred },
      history,
    );
    s.db
      .prepare("INSERT INTO test_carrier_decisions VALUES(?,?,?,?)")
      .run(row.seq, input.verdict, actor.user, now);
    s.audit(actor.user, "test-carrier-decision", row.order_id, {
      seller: row.seller,
      parcel: row.parcel,
      scan: row.seq,
      verdict: input.verdict,
      previous: history.at(-1).occurred_at,
      proposed: row.occurred,
    });
    return { verdict: input.verdict, replay: false };
  });
}
