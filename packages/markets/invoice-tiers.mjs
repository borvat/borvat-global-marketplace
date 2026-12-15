/** Owner's proposed synthetic EUR tiers. One legal seller and one calendar
 * week. This pure illustration is intentionally outside settlement. */
export const invoiceScale = Object.freeze(
  [
    [1, 10, 0],
    [11, 25, 7],
    [26, 125, 5],
    [126, 250, 4],
    [251, 1000, 3],
    [1001, null, 2],
  ].map(([from, through, rateCents]) =>
    Object.freeze({ from, through, rateCents }),
  ),
);

export function previewInvoiceTiers(quantity) {
  if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > 1_000_000)
    throw new RangeError("INVALID_PREVIEW_QUANTITY");
  const rows = invoiceScale.map(({ from, through, rateCents }) => {
    const count = Math.max(
      0,
      Math.min(through ?? quantity, quantity) - from + 1,
    );
    return { from, through, rateCents, count, amountCents: count * rateCents };
  });
  const next = invoiceScale.find(
    (row) => row.through === null || row.through > quantity,
  );
  return {
    quantity,
    feeCents: rows.reduce((sum, row) => sum + row.amountCents, 0),
    nextCents: next.rateCents,
    rows,
  };
}
