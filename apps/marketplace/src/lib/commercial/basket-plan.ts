/** Buyer-selected combinations. This is a comparison of the current catalogue,
 * not a reservation or a reason to bypass a fresh server quote.
 */
import type { DemoSnapshot, DemoCartLine, DemoOffer } from "./demo-adapter";
import { listCartCommands } from "./list-pricing";
import { basketOption, checkedSwitch, type BasketOption } from "./basket-check";
import type { BuyerCountry } from "./buyer-discovery";
import { cartLines, sellerGroups } from "./basket";
import { soldIn } from "./product-listing";
import { maxOrderable, rateForLines } from "./shop-pricing";
import {
  deliveryPrice,
  type DeliveryRate,
} from "../../../../../packages/markets/delivery-rates.mjs";

type Change = Pick<BasketOption, "source" | "target" | "title" | "quantity">;
type Cost = BasketOption["before"];
type Shop = {
  sellerId: string;
  name: string;
  subtotal: number;
  shipping: number;
  rate?: DeliveryRate;
};
type Candidate = {
  changes: Change[];
  before: Cost;
  after: Cost;
  key: string;
  cart: DemoCartLine[];
};
export type BasketPlan = Omit<Candidate, "cart"> & {
  separate: boolean;
  original: Shop[];
  proposed: Shop[];
};
type Ready = { source: DemoOffer; title: string; quantity: number; targets: DemoOffer[] };
const invalid = "Je mandje of de aanbieding is gewijzigd. Vergelijk opnieuw.";
const prefix = "combination-v1:";
export const COMBINATION_LIMIT = 8192;

function choices(snapshot: DemoSnapshot, country: BuyerCountry): Ready[] | null {
  if (
    snapshot.operator ||
    snapshot.connectionError ||
    snapshot.cart.length < 2 ||
    snapshot.cart.length > 30
  )
    return null;
  const lines = cartLines(snapshot, country);
  if (lines.some((l) => l.issue)) return null;
  const eligible = new Map<string, DemoOffer[]>();
  const relevant = new Set(lines.map((l) => l.offer!.skuId));
  for (const offer of snapshot.offers) {
    if (!relevant.has(offer.skuId) || !soldIn(offer, country) || offer.availabilityExample < 1)
      continue;
    const options = eligible.get(offer.skuId) ?? [];
    options.push(offer);
    eligible.set(offer.skuId, options);
  }
  let combinations = 1,
    variable = 0;
  const result: Ready[] = [];
  for (const line of lines) {
    const source = line.offer!;
    const matches = (eligible.get(source.skuId) ?? []).filter(
      (o) =>
        o.productId === source.productId &&
        o.packQuantity === source.packQuantity &&
        o.variant === source.variant &&
        o.sellerId !== source.sellerId &&
        maxOrderable(o.availabilityExample) >= line.quantity,
    );
    combinations *= 1 + matches.length;
    // Never sample the first N vendors in a large catalogue. Fall back to the
    // complete one-change comparison so listing order cannot decide inclusion.
    if (combinations > COMBINATION_LIMIT) return null;
    if (matches.length > 0) variable++;
    matches.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    result.push({
      source,
      title: line.product!.title,
      quantity: line.quantity,
      targets: [source, ...matches],
    });
  }
  return variable > 1 ? result : null;
}

const fee = (subtotal: number, rate?: DeliveryRate) => deliveryPrice("standaard", subtotal, rate);
const total = (items: number, shipping: number): Cost => ({
  items,
  shipping,
  total: items + shipping,
});

function combined(
  snapshot: DemoSnapshot,
  country: BuyerCountry,
  single: BasketOption | null,
): Candidate | null {
  const rows = choices(snapshot, country);
  if (!rows) return null;
  const separate = snapshot.checkoutPolicy === "separate";
  const targets: DemoOffer[] = [];
  const quantities = new Map<string, number>(),
    subtotals = new Map<string, number>();
  const original = sellerGroups(cartLines(snapshot, country), country);
  const items = original.reduce((n, g) => n + g.totals.subtotalCents, 0);
  const before = total(
    items,
    separate ? original.reduce((n, g) => n + g.totals.shippingCents, 0) : fee(items),
  );
  // Equal cost never justifies overriding an explicit choice, or changing more
  // sellers than necessary. Prefer fewer shops, then a stable offer order.
  let ceiling = single?.after.total ?? before.total;
  let best: DemoOffer[] = [];
  let changeCount = 0,
    shops = 0,
    final = before;
  function visit(i: number, price: number, shipping: number, changes: number) {
    if (i === rows!.length) {
      if (changes < 2) return;
      const after = total(price, separate ? shipping : fee(price));
      if (
        after.total > ceiling ||
        (after.total === ceiling &&
          (!best.length ||
            changes > changeCount ||
            (changes === changeCount && subtotals.size >= shops)))
      )
        return;
      best = targets.slice();
      ceiling = after.total;
      changeCount = changes;
      shops = subtotals.size;
      final = after;
      return;
    }
    const { source, quantity, targets: options } = rows![i];
    for (const offer of options) {
      const oldQty = quantities.get(offer.id) ?? 0;
      if (oldQty + quantity > maxOrderable(offer.availabilityExample)) continue;
      const amount = offer.priceCents * quantity;
      // Adding products can make delivery free. Only the goods are a lower bound.
      if (price + amount > ceiling) continue;
      const shop = offer.sellerId;
      const old = subtotals.get(shop) ?? 0;
      const rate = offer.rates?.[country];
      const updated = separate ? shipping - fee(old, rate) + fee(old + amount, rate) : 0;
      quantities.set(offer.id, oldQty + quantity);
      subtotals.set(shop, old + amount);
      targets[i] = offer;
      visit(i + 1, price + amount, updated, changes + Number(source.id !== offer.id));
      if (oldQty) quantities.set(offer.id, oldQty);
      else quantities.delete(offer.id);
      if (old) subtotals.set(shop, old);
      else subtotals.delete(shop);
    }
  }
  visit(0, 0, 0, 0);
  if (!best.length) return null;
  const merged = new Map<string, DemoCartLine>();
  const changes: Change[] = [];
  rows.forEach(({ source, title, quantity }, i) => {
    const target = best[i];
    const previous = merged.get(target.id);
    if (previous) previous.quantity += quantity;
    else merged.set(target.id, { offerId: target.id, quantity });
    if (source.id !== target.id) changes.push({ source, title, quantity, target });
  });
  const cart = [...merged.values()];
  const key =
    prefix +
    JSON.stringify([
      country,
      separate,
      rows.map((r) => [r.quantity, r.source]),
      changes,
      cart,
      before,
      final,
    ]);
  return { key, cart, changes, before, after: final };
}

function reviewShops(snapshot: DemoSnapshot, country: BuyerCountry): Shop[] {
  return sellerGroups(cartLines(snapshot, country), country).map(
    ({ sellerId, name, items, totals }) => ({
      sellerId,
      name,
      subtotal: totals.subtotalCents,
      shipping: totals.shippingCents,
      rate: rateForLines(items, country),
    }),
  );
}
export function basketPlan(snapshot: DemoSnapshot, country: BuyerCountry): BasketPlan | null {
  if (!snapshot.cart.length || snapshot.operator || snapshot.connectionError) return null;
  const single = basketOption(snapshot, country);
  const multi = combined(snapshot, country, single);
  if (!single && !multi) return null;
  const candidate = multi ?? {
    key: single!.key,
    cart: checkedSwitch(snapshot, country, single!.key),
    changes: [
      {
        source: single!.source,
        target: single!.target,
        title: single!.title,
        quantity: single!.quantity,
      },
    ],
    before: single!.before,
    after: single!.after,
  };
  const { cart, ...plan } = candidate;
  return {
    ...plan,
    separate: snapshot.checkoutPolicy === "separate",
    original: reviewShops(snapshot, country),
    proposed: reviewShops({ ...snapshot, cart }, country),
  };
}

/** Re-evaluate the exact suggestion and all affected lines immediately before
 * the one write. Never apply parts of a proposal or customer-provided prices. */
export function checkedBasket(snapshot: DemoSnapshot, country: BuyerCountry, key: string) {
  if (!key.startsWith(prefix)) return checkedSwitch(snapshot, country, key);
  const review = combined(snapshot, country, basketOption(snapshot, country));
  if (!review || key !== review.key) throw Error(invalid);
  return review.cart;
}

/** One in-memory undo while this exact basket and catalogue are still current.
 * Persist via the existing adapter so concurrent tabs and busy checkout still win. */
export function basketCommands(read: () => DemoSnapshot, write: (cart: DemoCartLine[]) => void) {
  let last: {
    country: BuyerCountry;
    key: string;
    applied: DemoCartLine[];
    original: DemoCartLine[];
    offers: DemoOffer[];
  } | null = null;
  return {
    ...listCartCommands(read, write),
    acceptBasketOption(country: BuyerCountry, key: string) {
      const before = read();
      const cart = checkedBasket(before, country, key);
      write(cart);
      last = { country, key, applied: read().cart, original: before.cart, offers: before.offers };
    },
    undoBasketOption(country: BuyerCountry, key: string) {
      const current = read();
      if (
        !last ||
        last.key !== key ||
        last.country !== country ||
        last.applied !== current.cart ||
        last.offers !== current.offers ||
        current.operator ||
        current.connectionError ||
        cartLines({ ...current, cart: last.original }, country).some((l) => l.issue)
      )
        throw Error(invalid);
      write(last.original);
      last = null;
    },
  };
}
