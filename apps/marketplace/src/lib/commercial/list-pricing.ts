import type { BuyerCountry } from "./buyer-discovery";
import type { DemoCartLine, DemoSnapshot, DemoOffer } from "./demo-adapter";
import { cartLines, priceAgreement, sellerGroups } from "./basket";
import { MAX_LINE_QUANTITY, maxOrderable, rateForLines } from "./shop-pricing";
import { soldIn } from "./product-listing";
import { listLines, type ListItem, type ShoppingList } from "./shopping-lists";

const matches = (item: ListItem, offer: DemoOffer) =>
  offer.productId === item.productId &&
  offer.skuId === item.skuId &&
  offer.packQuantity === item.packQuantity;

export function currentChoices(snapshot: DemoSnapshot, country: BuyerCountry, item: ListItem) {
  const offers = snapshot.offers.filter((o) => matches(item, o) && soldIn(o, country));
  const product = snapshot.products.find((p) => p.id === item.productId);
  const selected =
    product && offers.find((o) => o.id === item.offerId && o.sellerId === item.sellerId);
  const available = !!selected && item.quantity <= maxOrderable(selected.availabilityExample);
  const alternatives = product
    ? offers.filter(
        (o) =>
          o.sellerId !== item.sellerId &&
          maxOrderable(o.availabilityExample) >= item.quantity &&
          (!selected || o.variant === selected.variant),
      )
    : [];
  return { product, selected, available, alternatives };
}
const unavailable = (snapshot: DemoSnapshot) =>
  !!(snapshot.operator || snapshot.connectionError || snapshot.restored === false);
function cost(snapshot: DemoSnapshot, country: BuyerCountry, cart: DemoCartLine[]) {
  if (!cart.length || cart.length > 30 || unavailable(snapshot)) return null;
  const lines = cartLines({ ...snapshot, cart }, country);
  if (lines.some((l) => l.issue)) return null;
  const separate = snapshot.checkoutPolicy === "separate";
  if (!separate && rateForLines(lines, country)) return null;
  const groups = sellerGroups(lines, country);
  const agreements = separate
    ? groups.map((g) => priceAgreement(g.items, "standaard", country, "separate"))
    : [priceAgreement(lines, "standaard", country)];
  const items = agreements.reduce((n, a) => n + a.subtotalCents, 0);
  const shipping = agreements.reduce((n, a) => n + a.shippingCents, 0);
  return { items, shipping, total: items + shipping, separate, groups, agreements };
}
export function listReview(snapshot: DemoSnapshot, country: BuyerCountry, entries: ListItem[]) {
  const valid = listLines.safeParse(entries);
  if (!valid.success || !valid.data.length || unavailable(snapshot)) return null;
  const wanted = valid.data;
  if (wanted.some((l) => !currentChoices(snapshot, country, l).available)) return null;
  const cart = wanted.map(({ offerId, quantity }) => ({ offerId, quantity }));
  const standalone = cost(snapshot, country, cart);
  if (!standalone) return null;
  const combined = new Map(snapshot.cart.map((l) => [l.offerId, { ...l }]));
  for (const l of cart) {
    const before = combined.get(l.offerId);
    combined.set(l.offerId, before ? { ...before, quantity: before.quantity + l.quantity } : l);
  }
  const projected = [...combined.values()];
  const after =
    combined.size <= 30 &&
    snapshot.storageStatus !== "unavailable" &&
    new Set(snapshot.cart.map((l) => l.offerId)).size === snapshot.cart.length &&
    projected.every(
      (l) => Number.isSafeInteger(l.quantity) && l.quantity >= 1 && l.quantity <= MAX_LINE_QUANTITY,
    )
      ? cost(snapshot, country, projected)
      : null;
  return {
    standalone,
    cart,
    after,
    projected,
    key: after
      ? JSON.stringify([country, wanted, standalone.agreements, snapshot.cart, after.agreements])
      : null,
  };
}
export function budgetStatus(list: ShoppingList, review: ReturnType<typeof listReview>) {
  return !review || list.budgetCents === null ? null : list.budgetCents - review.standalone.total;
}

/** No quantities or prices are written until every item and the current
 * basket have been re-evaluated. Adapters keep their existing storage guards. */
export function listCartCommands(read: () => DemoSnapshot, write: (cart: DemoCartLine[]) => void) {
  return {
    addShoppingList(country: BuyerCountry, entries: ListItem[], key: string) {
      const review = listReview(read(), country, entries);
      if (!review?.key || key !== review.key)
        throw Error("Je lijstje of je mandje is gewijzigd. Controleer het totaal opnieuw.");
      write(review.projected);
    },
  };
}
