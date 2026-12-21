/** Warehouse exercise. One row describes one sold pack, never a loose unit.
 * These are recommendations for a separate reviewer. Every row stays in
 * quarantine. No inventory quantity, title, debt or refund is decided here. */
import { ensure, fields, serial, whole } from "./catalog.mjs";

export const packConditions = Object.freeze([
  "sealed",
  "opened",
  "damaged",
  "incomplete",
]);
export const controlCodes = Object.freeze([
  "both",
  "safety",
  "data",
  "ownership",
  "unknown",
  "checked",
]);

const someCases = ["review", "dispute", "credited"];
const rowsFor = (s, id, n) =>
  s.checks.filter((row) => row.ticket === id && row.number === n);
export function flaggedReturns(s) {
  return new Set(
    s.checks.filter((row) => row.alerts.length).map((row) => row.ticket),
  );
}
export function returnBacklog(s, ticket) {
  if (
    !ticket.receivedAt ||
    !ticket.inspected ||
    !someCases.includes(ticket.status)
  )
    return [];
  return Array.from({ length: ticket.qty }, (_, i) => i + 1).filter(
    (n) => !rowsFor(s, ticket.id, n).length,
  );
}
function single(rows) {
  ensure(rows.length === 1, "scope");
  return rows[0];
}

function route(ticket, sale, data, alerts) {
  if (alerts.includes("safety")) return "safetyReview";
  if (alerts.includes("data")) return "privacyReview";
  if (ticket.status !== "credited" || data.control === "ownership")
    return "rightsReview";
  if (!data.scan) return "identityReview";
  if (data.units !== sale.pack) return "packReview";
  if (
    ticket.reason === "wrongItem" ||
    (ticket.reason === "damage" && data.condition !== "damaged")
  )
    return "itemReview";
  if (data.control !== "checked") return "controlReview";
  return {
    sealed: "stockReview",
    opened: "boxReview",
    damaged: "repairReview",
    incomplete: "partsReview",
  }[data.condition];
}

/** Re-evaluate the preview when recording it. A rescan cites the preceding
 * record for this exact pack. Serious alerts survive every correction. */
export function prepareCheck(s, owner, data) {
  fields(data, [
    "id",
    "number",
    "scan",
    "units",
    "control",
    "condition",
    "previous",
  ]);
  const { id, number, scan, units, control, condition, previous } = data;
  const { company, seller, tag } = owner;
  ensure(s.company === company && s.seller === seller, "scope");
  const r = single(s.returns.filter((row) => row.id === id));
  const o = single(s.orders.filter((row) => row.id === r.order));
  const product = single(s.products.filter((row) => row.sku === o.sku));
  const gtin = serial(o.gtin);
  ensure(
    typeof id === "string" &&
      id.startsWith("RT-" + tag + "-") &&
      o.id.startsWith("BV-" + tag + "-") &&
      o.sku.startsWith(tag + "-") &&
      r.sku === o.sku &&
      product.pack === o.pack &&
      gtin &&
      serial(product.gtin) === gtin,
    "scope",
  );
  ensure(
    o.stage === "delivered" &&
      whole(o.receivedAt, 1, r.openedAt) &&
      whole(r.openedAt, o.receivedAt, s.at) &&
      whole(r.receivedAt, r.openedAt, s.at) &&
      whole(r.qty, 1, o.qty) &&
      whole(number, 1, r.qty) &&
      whole(o.pack, 1, 1000) &&
      r.amountCents === o.priceCents * r.qty &&
      someCases.includes(r.status) &&
      (r.inspected === condition || (r.inspected === "mixed" && r.qty > 1)) &&
      packConditions.includes(condition),
    "stage",
  );
  ensure(scan === null || serial(scan) === gtin, "labelMismatch");
  ensure(units === null || whole(units, 0, 1000), "packCount");
  ensure(controlCodes.includes(control), "fields");
  const credits = s.credits.filter((row) => row.ticket === id);
  let credit = null,
    original = null;
  if (r.status === "credited") {
    const note = single(credits);
    const doc = single(s.invoices.filter((row) => row.order === o.id));
    ensure(
      r.decision === "refund" &&
        note.order === o.id &&
        doc.id === note.original &&
        doc.id.startsWith("TEST-INV-" + tag + "-") &&
        note.id.startsWith("TEST-CR-" + tag + "-") &&
        note.amountCents === r.amountCents &&
        whole(note.issuedAt, Math.max(doc.issuedAt, r.receivedAt), s.at),
      "scope",
    );
    credit = note.id;
    original = note.original;
  } else
    ensure(
      !credits.length &&
        (r.status === "review"
          ? ["repair", "replace"].includes(r.decision)
          : r.decision === "decline"),
      "stage",
    );
  const past = rowsFor(s, id, number),
    last = past.at(-1);
  ensure(previous === (last?.ref ?? null), "stale");
  const label = scan === null ? null : gtin;
  ensure(
    !last ||
      last.label !== label ||
      last.units !== units ||
      last.control !== control ||
      last.condition !== condition,
    "unchanged",
  );
  const alerts = ["safety", "data"].filter(
    (code) =>
      control === code ||
      control === "both" ||
      past.some((row) => row.control === code || row.control === "both"),
  );
  return {
    ref: `TEST-Q-${tag}-${s.checks.length + 1}`,
    previous,
    shop: s.shop,
    company,
    seller,
    order: o.id,
    ticket: id,
    sku: r.sku,
    pack: o.pack,
    gtin,
    number,
    label,
    units,
    condition,
    control,
    alerts,
    original,
    credit,
    receivedAt: r.receivedAt,
    quarantined: true,
    next: route(r, o, data, alerts),
  };
}
