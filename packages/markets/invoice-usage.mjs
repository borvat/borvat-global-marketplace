import { deliveryWeek } from "./settlement.mjs";
import { previewInvoiceTiers } from "./invoice-tiers.mjs";

// Count only verified delegated originals supplied by a single company reader.
// The receipt calendar helper provides dates in Amsterdam. Neither its due
// date nor receipt, order or observation times serve as invoice evidence.
export const invoicePreviewScope = "invoice-fee-preview-v1";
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
