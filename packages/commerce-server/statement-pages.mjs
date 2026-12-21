/** Optional local statement transport. Page size limits transfer volume,
 * never the set of orders used in the Wednesday calculation. */
import { createHash } from "node:crypto";
import { shopDay } from "../markets/settlement.mjs";
import {
  statementScope as scope,
  statementPageSize as size,
  statementContents,
  statementByteLimit,
  statementRowLimit,
} from "../markets/statement-pages.mjs";
import { fail } from "./commerce-errors.mjs";

const invalid = () => fail("INVALID_SETTLEMENT_PAGE", 422);
const changed = () => fail("SETTLEMENT_SNAPSHOT_CHANGED", 409);
function request(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const { action, revision, offset } = input;
  const keys = Object.keys(input).sort().join(",");
  const open = action === "open";
  const page = action === "page";
  if (open && keys === "action") return { action, offset: 0 };
  if (
    (!open && !page && action !== "finish") ||
    keys !== (page ? "action,offset,revision" : "action,revision") ||
    typeof revision !== "string" ||
    !/^[a-f0-9]{64}$/.test(revision) ||
    (page &&
      (!Number.isSafeInteger(offset) ||
        offset <= 0 ||
        offset % size ||
        offset >= statementRowLimit))
  )
    invalid();
  return { action, revision, offset: offset ?? 0 };
}

function prepare({ name, tasks, summary }, asOf) {
  const { deliveries, weeks, claims, transfers, asOf: at, ...totals } = summary;
  if (at !== asOf) changed();
  const parts = [tasks, deliveries, weeks, claims, transfers];
  const sizes = parts.map((list) => list.length);
  if (sizes.reduce((a, b) => a + b, 0) > statementRowLimit)
    fail("SETTLEMENT_REVIEW_REQUIRED", 409);
  const header = { name, summary: totals };
  const rows = parts.flat();
  const text = statementContents(header, sizes, rows);
  if (Buffer.byteLength(text) > statementByteLimit)
    fail("SETTLEMENT_REVIEW_REQUIRED", 409);
  const revision = createHash("sha256").update(text).digest("hex");
  const firstRelease = claims.reduce(
    (min, c) =>
      c.status === "open" && c.deadline != null
        ? Math.min(min, c.deadline)
        : min,
    Infinity,
  );
  return { header, sizes, revision, rows, firstRelease };
}

function select(model, { action, revision, offset }, asOf) {
  const { header, rows, sizes } = model;
  const label = {
    scope,
    revision: model.revision,
    asOf,
    seller: header.summary.seller,
    company: header.summary.company,
  };
  if (action === "open" && revision === model.revision)
    return { ...label, action: "current" };
  if (action !== "open" && revision !== model.revision) changed();
  if (action === "finish") return { ...label, action, header };
  if (offset && offset >= rows.length) invalid();
  return {
    ...label,
    action: "page",
    offset,
    ...(!offset && { sizes }),
    rows: rows.slice(offset, offset + size),
  };
}

// One bounded seller projection, shared by no other service. SQLite reports
// writes from this connection and from another through different counters.
// Overnight calendar changes, claim deadlines and appeal windows can affect
// a statement without a write. No roles, decisions or tokens are cached.
export function statementPages(store, authorize, load, inputs) {
  const local = store.db.prepare("SELECT total_changes() AS n");
  const external = store.db.prepare("PRAGMA data_version");
  const decisions = store.db.prepare(`SELECT due_at FROM support_events
   WHERE seller=? AND state='decided' AND due_at IS NOT NULL`);
  let saved;
  function valid(entry, at) {
    return (
      !!entry && at >= entry.at && at < entry.until && shopDay(at) === entry.day
    );
  }
  function version(shop) {
    return JSON.stringify([
      shop.seller,
      shop.company,
      local.get().n,
      external.get().data_version,
      inputs(shop),
    ]);
  }
  function projection(token, shop, at) {
    const key = version(shop);
    const receiver = store.receivers[shop.company];
    if (
      valid(saved, at) &&
      saved.key === key &&
      saved.receiver === receiver &&
      saved.invoicing === store.testInvoicing &&
      saved.scans === store.testReturnScans &&
      saved.mailbox === store.testMailbox
    )
      return saved;
    saved = undefined;
    const model = prepare(load(token, shop, at), at);
    let until = model.firstRelease;
    for (const row of decisions.iterate(shop.seller)) {
      const instant = Date.parse(row.due_at);
      if (!Number.isSafeInteger(instant))
        fail("SETTLEMENT_REVIEW_REQUIRED", 409);
      if (instant > at) until = Math.min(until, instant);
    }
    if (key !== version(shop)) changed();
    saved = {
      model,
      key,
      at,
      until,
      receiver,
      invoicing: store.testInvoicing,
      scans: store.testReturnScans,
      mailbox: store.testMailbox,
      day: shopDay(at),
    };
    return saved;
  }
  return Object.freeze({
    scope,
    read(token, input) {
      return store.tx(() => {
        if (
          store.checkoutPolicy !== "separate" ||
          !store.testMailbox ||
          !store.testFees
        )
          fail("TEST_SCOPE_REQUIRED", 409);
        const shop = authorize(token);
        const wanted = request(input);
        const entry = projection(token, shop, store.now());
        const current = authorize(token);
        const at = store.now();
        if (
          !valid(entry, at) ||
          shop.seller !== current.seller ||
          shop.company !== current.company
        )
          changed();
        return structuredClone(select(entry.model, wanted, at));
      });
    },
  });
}
