// Optional MCP Apps rendering step. The host can choose exact public IDs,
// never the seller, title, photograph, link, price or delivery promise.
import { z } from "zod";
import {
  shoppingInputs,
  type ShoppingDesk,
  type ShoppingItem,
} from "../../src/lib/commercial/shopping-assistant";

export const selectionInput = shoppingInputs.search_borvat
  .pick({
    country: true,
    language: true,
    maxDeliveredCents: true,
    arriveBy: true,
  })
  .extend({
    offerIds: z
      .array(shoppingInputs.get_borvat_product.shape.offerId)
      .min(1)
      .max(4)
      .refine((ids) => new Set(ids).size === ids.length)
      .describe("One to four different exact BORVAT offer IDs just read for this buyer."),
  });

export type SelectionInput = z.infer<typeof selectionInput>;

export function selection(desk: ShoppingDesk, input: SelectionInput) {
  const q = selectionInput.parse(input);
  const hits = q.offerIds.map((offerId) =>
    desk.product({ country: q.country, language: q.language, offerId }),
  );
  const { country, language, observedAt } = hits[0];
  const offers: ShoppingItem[] = [];
  for (const { selected } of hits) {
    if (
      !selected ||
      !selected.estimatedArrival ||
      (q.maxDeliveredCents !== undefined && selected.deliveredCents > q.maxDeliveredCents) ||
      (q.arriveBy && selected.estimatedArrival.to > q.arriveBy)
    )
      continue;
    const { description: _, specifications: __, ...offer } = selected;
    offers.push(offer);
  }
  return {
    mode: "synthetic-read-only" as const,
    pricing: "one-pack-standard-delivery" as const,
    estimatesOnly: true as const,
    verifyInShop: true as const,
    country,
    language,
    currency: "EUR" as const,
    observedAt,
    maxDeliveredCents: q.maxDeliveredCents ?? null,
    arriveBy: q.arriveBy ?? null,
    omitted: q.offerIds.length - offers.length,
    samePack:
      offers.length >= 2 &&
      offers.every(
        (o) =>
          o.productId === offers[0].productId &&
          o.skuId === offers[0].skuId &&
          o.packQuantity === offers[0].packQuantity,
      ),
    offers,
  };
}
