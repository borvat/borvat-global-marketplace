import type { DemoOffer, DemoSnapshot } from "./demo-adapter";
import type { BuyerCountry } from "./buyer-discovery";
import { cartLines } from "./basket";
import { soldIn } from "./product-listing";
import {
  deliveryPrice,
  type DeliveryRate,
} from "../../../../../packages/markets/delivery-rates.mjs";
import { maxOrderable } from "./shop-pricing";

const fee = (subtotal: number, rate?: DeliveryRate) => deliveryPrice("standaard", subtotal, rate);
const summary = (items: number, shipping: number) => ({ items, shipping, total: items + shipping });
type Cost = ReturnType<typeof summary>;
export type BasketOption = {
  source: DemoOffer;
  target: DemoOffer;
  title: string;
  quantity: number;
  before: Cost;
  after: Cost;
  key: string;
};

// Compare exactly one substitution. The same product, SKU, pack size and number of packs
// must remain available. Only the two affected shop subtotals can change in split mode.
export function basketOption(snapshot: DemoSnapshot, country: BuyerCountry): BasketOption | null {
  if (!snapshot.cart.length || snapshot.operator || snapshot.connectionError) return null;
  const lines = cartLines(snapshot, country);
  if (lines.some((l) => l.issue)) return null;
  const grouped = new Map<string, number>(),
    quantities = new Map<string, number>();
  const rates = new Map<string, DeliveryRate | undefined>();
  const bySku = new Map<string, DemoOffer[]>();
  for (const o of snapshot.offers) {
    if (!soldIn(o, country) || o.availabilityExample < 1) continue;
    const set = bySku.get(o.skuId) ?? [];
    set.push(o);
    bySku.set(o.skuId, set);
  }
  let items = 0;
  for (const line of lines) {
    const seller = line.offer!.sellerId;
    rates.set(seller, line.offer!.rates?.[country]);
    grouped.set(seller, (grouped.get(seller) ?? 0) + line.lineTotal);
    quantities.set(line.offerId, line.quantity);
    items += line.lineTotal;
  }
  const separate = snapshot.checkoutPolicy === "separate";
  const shipping = separate
    ? [...grouped].reduce((sum, [seller, n]) => sum + fee(n, rates.get(seller)), 0)
    : fee(items);
  const before = summary(items, shipping);
  let best: Omit<BasketOption, "key"> | null = null;
  for (const { offer, product, quantity, lineTotal } of lines) {
    const source = offer!;
    const from = grouped.get(source.sellerId)!;
    for (const target of bySku.get(source.skuId) ?? []) {
      if (
        target.sellerId === source.sellerId ||
        target.productId !== source.productId ||
        target.packQuantity !== source.packQuantity ||
        target.variant !== source.variant ||
        quantity + (quantities.get(target.id) ?? 0) > maxOrderable(target.availabilityExample)
      )
        continue;
      const to = grouped.get(target.sellerId) ?? 0;
      const amount = target.priceCents * quantity;
      const sum = items - lineTotal + amount;
      const fromRate = source.rates?.[country],
        toRate = target.rates?.[country];
      const nextShipping = separate
        ? shipping -
          fee(from, fromRate) -
          fee(to, toRate) +
          fee(from - lineTotal, fromRate) +
          fee(to + amount, toRate)
        : fee(sum);
      const after = summary(sum, nextShipping);
      if (after.total >= before.total) continue;
      if (
        best &&
        (after.total > best.after.total ||
          (after.total === best.after.total && target.id >= best.target.id))
      )
        continue;
      best = { source, target, title: product!.title, quantity, before, after };
    }
  }
  if (!best) return null;
  // Re-run the comparison on confirmation. A change to another item, the selected
  // country, the delivery rule, price, pack, availability or seller voids this view.
  const key = JSON.stringify([country, separate, lines.map((l) => [l.quantity, l.offer]), best]);
  return { ...best, key };
}

export function checkedSwitch(snapshot: DemoSnapshot, country: BuyerCountry, key: string) {
  const match = basketOption(snapshot, country);
  if (!match || key !== match.key)
    throw Error("Je mandje of de aanbieding is gewijzigd. Vergelijk opnieuw.");
  const merge = snapshot.cart.some((l) => l.offerId === match.target.id);
  return snapshot.cart.flatMap<DemoSnapshot["cart"][number]>((line) => {
    if (line.offerId === match.source.id)
      return merge ? [] : [{ offerId: match.target.id, quantity: match.quantity }];
    if (line.offerId === match.target.id)
      return [{ offerId: line.offerId, quantity: line.quantity + match.quantity }];
    return [line];
  });
}
