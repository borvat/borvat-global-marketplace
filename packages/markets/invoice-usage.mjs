import { deliveryWeek } from "./settlement.mjs";
import { invoiceScale, previewInvoiceTiers } from "./invoice-tiers.mjs";

// Count only verified delegated originals supplied by a single company reader.
// The receipt calendar helper provides dates in Amsterdam. Neither its due
// date nor receipt, order or observation times serve as invoice evidence.
export const invoicePreviewScope = "invoice-fee-preview-v1";
export const invoicePageScope = "invoice-register-pages-v1";
export const invoicePageSize = 50;
export const invoiceExportSize = 250;
export const unresolvedUsage = () => ({
  scope: invoicePreviewScope,
  state: "review",
});
function label(value) {
  return (
    typeof value === "string" && value.length > 0 && value.trim() === value
  );
}
export function invoiceWeeks({ company, seller, asOf, issued }) {
  if (!label(company) || !label(seller) || !Array.isArray(issued))
    return unresolvedUsage();
  const byId = new Map(),
    byOrder = new Map(),
    weeks = new Map();
  function slot(at) {
    const { from, through } = deliveryWeek(at);
    if (!weeks.has(from)) weeks.set(from, { from, through, quantity: 0 });
    return weeks.get(from);
  }
  try {
    slot(asOf);
    for (const entry of issued) {
      if (
        !entry ||
        !label(entry.id) ||
        !label(entry.order) ||
        !Number.isSafeInteger(entry.issuedAt) ||
        entry.issuedAt <= 0 ||
        entry.issuedAt > asOf
      )
        return unresolvedUsage();
      const { id, order, issuedAt } = entry;
      if (byId.has(id)) {
        const prior = byId.get(id);
        if (prior.order !== order || prior.issuedAt !== issuedAt)
          return unresolvedUsage();
        continue;
      }
      // A test portion can have only one original document.
      if (byOrder.has(order)) return unresolvedUsage();
      byOrder.set(order, id);
      byId.set(id, { order, issuedAt });
      slot(issuedAt).quantity++;
    }
    const result = [...weeks.values()]
      .sort((a, b) => b.from.localeCompare(a.from))
      .map(({ from, through, quantity }) => {
        const { feeCents } = previewInvoiceTiers(quantity);
        return { from, through, quantity, feeCents };
      });
    return { scope: invoicePreviewScope, state: "ready", weeks: result };
  } catch (error) {
    if (error instanceof RangeError) return unresolvedUsage();
    throw error;
  }
}
// Relate every cent in a weekly preview to an original in this shop's
// authenticated register. Use only a verified issue time. At equal timestamps
// sort by the original reference in code-unit order, independent of locale.
function validWeek(entry) {
  if (
    !entry ||
    typeof entry.from !== "string" ||
    !/^\d{4}-\d\d-\d\d$/.test(entry.from)
  )
    return false;
  const slot = deliveryWeek(Date.parse(entry.from + "T12:00:00Z"));
  return (
    slot.from === entry.from &&
    slot.through === entry.through &&
    previewInvoiceTiers(entry.quantity).feeCents === entry.feeCents
  );
}
const marginal = (position) =>
  invoiceScale.find((band) => band.through === null || position <= band.through)
    .rateCents;
/** Only the authenticated, revision-bound API can provide a summary without
 * sending all supporting orders. Verify its date and tier arithmetic too. */
export function invoiceSummaries(usage) {
  if (
    usage?.scope !== invoicePreviewScope ||
    usage.state !== "ready" ||
    !Array.isArray(usage.weeks) ||
    !usage.weeks.length
  )
    return null;
  try {
    let previous;
    for (const entry of usage.weeks) {
      if (!validWeek(entry) || (previous && entry.from >= previous))
        return null;
      previous = entry.from;
    }
    return usage.weeks;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}
export function reviewInvoiceWeeks(usage, orders) {
  const weeks = invoiceSummaries(usage);
  if (!weeks || !Array.isArray(orders)) return null;
  try {
    const calendar = new Map(weeks.map((entry) => [entry.from, []])),
      references = new Set(),
      seen = new Set();
    for (const item of orders) {
      if (
        !item ||
        !label(item.order) ||
        seen.has(item.order) ||
        !["delegated", "seller"].includes(item.route)
      )
        return null;
      seen.add(item.order);
      if (item.route !== "delegated" || !item.invoice) {
        if (item.issuedAt !== undefined) return null;
        continue;
      }
      const {
        issuedAt,
        created,
        order,
        invoice: { id },
      } = item;
      if (
        !Number.isSafeInteger(issuedAt) ||
        issuedAt <= 0 ||
        !Number.isSafeInteger(created) ||
        created < 0 ||
        created > issuedAt ||
        !label(id) ||
        references.has(id)
      )
        return null;
      const list = calendar.get(deliveryWeek(issuedAt).from);
      if (!list) return null;
      references.add(id);
      list.push({ order, id, issuedAt });
    }
    const result = [];
    for (const { from, through, quantity, feeCents } of weeks) {
      const list = calendar.get(from);
      if (list.length !== quantity) return null;
      list.sort((a, b) => a.issuedAt - b.issuedAt || (a.id < b.id ? -1 : 1));
      const originals = list.map(({ order, id }, i) => ({
        order,
        id,
        position: i + 1,
        rateCents: marginal(i + 1),
      }));
      if (originals.reduce((sum, row) => sum + row.rateCents, 0) !== feeCents)
        return null;
      result.push({ from, through, quantity, feeCents, originals });
    }
    return result;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

// Comma-separated integer cents. Only controlled, letter-led references can
// enter a spreadsheet. No order keys, buyer data, invoice amounts, shop text
// or free-form fields. Unsupported identifiers disable this export only.
export function exportableInvoiceWeek(week) {
  try {
    if (
      !validWeek(week) ||
      !Array.isArray(week.originals) ||
      !week.quantity ||
      week.originals.length !== week.quantity
    )
      return false;
    const refs = new Set();
    for (const line of week.originals) {
      if (
        !line ||
        typeof line.id !== "string" ||
        !/^[A-Za-z][A-Za-z0-9_/-]{0,149}$/.test(line.id) ||
        refs.has(line.id) ||
        line.position !== refs.size + 1 ||
        line.rateCents !== marginal(refs.size + 1)
      )
        return false;
      refs.add(line.id);
    }
    return true;
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
}
export function invoicePreviewCsv(week) {
  if (!exportableInvoiceWeek(week)) return null;
  const rows = [
    "simulation,week_from,week_through,position,invoice_reference,preview_cents,currency",
  ];
  for (const line of week.originals) {
    rows.push(
      [
        "BORVAT_TEST",
        week.from,
        week.through,
        line.position,
        line.id,
        line.rateCents,
        "EUR",
      ].join(","),
    );
  }
  return rows.join("\r\n") + "\r\n";
}
