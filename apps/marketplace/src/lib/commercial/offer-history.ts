import { z } from "zod";
import type { DemoOffer } from "./demo-adapter";

const cents = z.number().int().min(1).max(100_000_000);
const changeSchema = z.strictObject({
  id: z.string().min(1).max(160),
  skuId: z.string().min(1).max(160),
  sellerId: z.string().min(1).max(160),
  at: z.iso.datetime(),
  kind: z.enum(["edit", "submit", "publish", "return"]),
  previousCents: cents,
  priceCents: cents,
});
export type OfferChange = z.infer<typeof changeSchema>;
export const changeLabels = {
  edit: "Prijs in concept gezet",
  submit: "Ter beoordeling ingediend",
  publish: "Aanbieding gepubliceerd",
  return: "Teruggestuurd naar concept",
} as const;

/** Replay only transitions of known test listings. Never import ownership, stock or a product. */
function transition(offer: DemoOffer, change: OfferChange): DemoOffer {
  if (
    offer.id !== change.id ||
    offer.skuId !== change.skuId ||
    offer.sellerId !== change.sellerId ||
    offer.priceCents !== change.previousCents ||
    (change.kind !== "edit" && change.priceCents !== offer.priceCents)
  )
    throw new Error("Dit voorbeeldaanbod bestaat niet.");
  switch (change.kind) {
    case "edit":
      return { ...offer, state: "draft", priceCents: change.priceCents };
    case "submit":
      if (offer.state !== "draft")
        throw new Error("Alleen een concept kan ter beoordeling worden aangeboden.");
      return { ...offer, state: "review" };
    case "publish":
    case "return":
      if (offer.state !== "review") throw new Error("Dit aanbod wacht niet op beoordeling.");
      return { ...offer, state: change.kind === "publish" ? "published" : "draft" };
  }
}

export function changeOffer(
  offer: DemoOffer,
  kind: OfferChange["kind"],
  at: string,
  priceCents = offer.priceCents,
) {
  const change = changeSchema.parse({
    id: offer.id,
    skuId: offer.skuId,
    sellerId: offer.sellerId,
    at,
    kind,
    previousCents: offer.priceCents,
    priceCents,
  });
  return { updated: transition(offer, change), change };
}

export function replayOffers(original: DemoOffer[], changes: unknown) {
  const byId = new Map(original.map((o) => [o.id, o]));
  const history: OfferChange[] = [];
  if (Array.isArray(changes))
    for (const raw of changes) {
      const parsed = changeSchema.safeParse(raw);
      if (!parsed.success) continue;
      const offer = byId.get(parsed.data.id);
      if (!offer) continue;
      try {
        byId.set(offer.id, transition(offer, parsed.data));
        history.push(parsed.data);
      } catch {
        // A stale event cannot invalidate unrelated offers, carts or order receipts.
      }
    }
  return { offers: [...byId.values()], history };
}
