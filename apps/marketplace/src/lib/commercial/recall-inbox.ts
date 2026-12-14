import { z } from "zod";
import { receiptId } from "./checkout-attempt";
import type { DemoSnapshot } from "./demo-adapter";

export const recallSummary = z
  .strictObject({
    unread: z.number().int().nonnegative().safe(),
    nextOrderId: receiptId.nullable(),
    products: z.array(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/)),
  })
  .refine(
    ({ unread, nextOrderId, products }) =>
      (unread === 0) === (nextOrderId === null) && (!unread || products.length > 0),
  );
export type RecallSummary = z.infer<typeof recallSummary>;

/** A recall can arrive after the storefront catalogue was fetched. Suppress
 * the affected offers for every seller, even if the buyer has read the notice.
 * The basket remains visible, blocked, and editable by the buyer. */
export function suppressRecalled(snapshot: DemoSnapshot, products: readonly string[]) {
  if (!products.length || snapshot.operator || snapshot.mode !== "connected-test") return snapshot;
  const blocked = new Set(products);
  if (
    !snapshot.products.some((p) => blocked.has(p.id)) &&
    !snapshot.offers.some((o) => blocked.has(o.productId))
  )
    return snapshot;
  return {
    ...snapshot,
    products: snapshot.products.filter((p) => !blocked.has(p.id)),
    offers: snapshot.offers.filter((o) => !blocked.has(o.productId)),
  };
}

export function updateRecalls(snapshot: DemoSnapshot, summary: RecallSummary) {
  if (snapshot.operator || snapshot.mode !== "connected-test") return snapshot;
  const next = suppressRecalled(snapshot, summary.products);
  const current = snapshot.recallSummary;
  if (
    !snapshot.recallUnavailable &&
    ((!current && !summary.unread && !summary.products.length) ||
      (current?.unread === summary.unread &&
        current.nextOrderId === summary.nextOrderId &&
        current.products.length === summary.products.length &&
        summary.products.every((p, i) => p === current.products[i])))
  )
    return next;
  return { ...next, recallSummary: summary, recallUnavailable: false };
}
