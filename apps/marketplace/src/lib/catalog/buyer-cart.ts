import { filled, whole } from "./evidence";

export type ProductQuote = { id: string; seller_id: string; price_cents: number; stock: number };
export type CatalogProduct = ProductQuote & { is_active: boolean; is_draft: boolean };
export type CartEntry = { id: string; quantity: number; products: CatalogProduct | null };
type ClipLink = {
  id: string;
  productId: string;
  sellerId: string;
  offerId: string;
  variantName: string;
  packQuantity: number;
  priceCentsSnapshot: number;
};
export type ProductSearch = { offer?: string; reel?: string; blocked?: boolean };

export function productSearch(raw: Record<string, unknown>): ProductSearch {
  // A rejected offer stays rejected when preferences or history are restored.
  if (Object.hasOwn(raw, "blocked")) return { blocked: true };
  if (!Object.hasOwn(raw, "offer") && !Object.hasOwn(raw, "reel")) return {};
  if (!filled(raw.offer) || raw.offer.length > 256 || raw.offer.trim() !== raw.offer)
    return { blocked: true };
  if (
    Object.hasOwn(raw, "reel") &&
    (!filled(raw.reel) || raw.reel.length > 128 || raw.reel.trim() !== raw.reel)
  )
    return { blocked: true };
  return { offer: raw.offer, ...(filled(raw.reel) ? { reel: raw.reel } : {}) };
}

export function linkedOffer<T extends ClipLink>(
  search: ProductSearch,
  product: ProductQuote,
  clips: T[],
): T | null {
  if (search.blocked || !search.offer || !whole(product.stock, 1)) return null;
  const matches = clips.filter(
    (r) =>
      r.productId === product.id &&
      r.offerId === search.offer &&
      (!search.reel || search.reel === r.id),
  );
  const [reel] = matches;
  if (
    !reel ||
    matches.length !== 1 ||
    !filled(reel.sellerId) ||
    reel.sellerId !== product.seller_id ||
    !filled(reel.variantName) ||
    !whole(reel.packQuantity, 1) ||
    !whole(product.price_cents) ||
    reel.priceCentsSnapshot !== product.price_cents
  )
    return null;
  return reel;
}

export function published(p: CatalogProduct | null): p is CatalogProduct {
  return (
    !!p &&
    filled(p.id) &&
    filled(p.seller_id) &&
    p.is_active === true &&
    p.is_draft === false &&
    whole(p.price_cents) &&
    whole(p.stock)
  );
}
export function nextQuantity(
  shown: ProductQuote,
  fresh: CatalogProduct | null,
  existing: number,
  add: number,
) {
  if (
    !published(fresh) ||
    shown.id !== fresh.id ||
    shown.seller_id !== fresh.seller_id ||
    shown.price_cents !== fresh.price_cents
  )
    throw Error("changed");
  const total = existing + add;
  if (!whole(existing) || !whole(add, 1) || !whole(total, 1) || total > fresh.stock)
    throw Error("stock");
  return total;
}
export function availableLine(line: CartEntry) {
  return (
    published(line.products) && whole(line.quantity, 1) && line.products.stock >= line.quantity
  );
}
export function cartView(lines: CartEntry[]) {
  let count = 0,
    subtotal = 0,
    unavailable = 0;
  for (const row of lines) {
    if (!whole(row.quantity, 1)) throw Error("invalid_cart");
    count += row.quantity;
    if (row.products && availableLine(row)) subtotal += row.quantity * row.products.price_cents;
    else unavailable++;
    if (!whole(count) || !whole(subtotal)) throw Error("invalid_total");
  }
  return { count, subtotal, unavailable };
}
export function cartAction(line: CartEntry, quantity: number) {
  if (!whole(quantity) || !filled(line.id) || !whole(line.quantity, 1)) throw Error("invalid_cart");
  if (quantity === 0) return "remove";
  if (!published(line.products) || quantity === line.quantity) throw Error("changed");
  if (quantity < line.quantity) return "reduce";
  if (quantity > line.products.stock) throw Error("stock");
  return "increase";
}
