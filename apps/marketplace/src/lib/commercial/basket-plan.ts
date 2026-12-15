/** Buyer-selected combinations. This is a comparison of the current catalogue,
 * not a reservation or a reason to bypass a fresh server quote.
 */
import type { DemoSnapshot, DemoCartLine, DemoOffer } from "./demo-adapter";
import { listCartCommands } from "./list-pricing";
import { basketOption, checkedSwitch, type BasketOption } from "./basket-check";
import type { BuyerCountry } from "./buyer-discovery";
import { cartLines, sellerGroups } from "./basket";
import { deliveryWindow } from "../../../../../packages/markets/delivery-calendar.mjs";
import { soldIn } from "./product-listing";
import { maxOrderable, rateForLines } from "./shop-pricing";
import {
  deliveryPrice,
  sameRate,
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

function choices(
  snapshot: DemoSnapshot,
  country: BuyerCountry,
  minChanges: number,
): Ready[] | null {
  if (
    snapshot.operator ||
    snapshot.connectionError ||
    snapshot.cart.length < minChanges ||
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
  return variable >= minChanges ? result : null;
}

const fee = (subtotal: number, rate?: DeliveryRate) => deliveryPrice("standaard", subtotal, rate);
const total = (items: number, shipping: number): Cost => ({
  items,
  shipping,
  total: items + shipping,
});

type Goal = "price" | "earlier" | "together";
type Ranked = {
  targets: DemoOffer[];
  after: Cost;
  rank: readonly number[];
};
const priorityPrefix = "priority-v1:";

function better(rank: readonly number[], previous?: Ranked) {
  if (!previous) return true;
  const i = rank.findIndex((value, i) => value !== previous.rank[i]);
  return i !== -1 && rank[i] < previous.rank[i];
}

// Track all viable goals in the same bounded traversal. A more expensive basket
// can still help a buyer in a hurry. Never prune on price during this search.
function rankedOptions(
  snapshot: DemoSnapshot,
  country: BuyerCountry,
  single: BasketOption | null,
  now: number | null,
): Partial<Record<Goal, Candidate>> {
  const rows = choices(snapshot, country, now === null ? 2 : 1);
  if (!rows) return {};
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
  const timing = new Map<string, { from: string; to: string }>();
  const rates = new Map<string, DeliveryRate | undefined>();
  for (const row of rows) {
    for (const offer of row.targets) {
      const shop = offer.sellerId,
        rate = offer.rates?.[country];
      if (rates.has(shop)) {
        if (!sameRate(rates.get(shop), rate)) return {};
        continue;
      }
      rates.set(shop, rate);
      if (separate && now !== null) {
        const { from, to } = deliveryWindow(now, country, "standaard", rate);
        timing.set(shop, { from, to });
      }
    }
  }
  const last = (shops: Iterable<string>) => {
    let day = "";
    for (const shop of shops) {
      const date = timing.get(shop)?.to ?? "";
      if (date > day) day = date;
    }
    return day;
  };
  const lastBefore = last(original.map((g) => g.sellerId));
  const priceLimit = single?.after.total ?? before.total;
  const winners: Partial<Record<Goal, Ranked>> = {};
  function consider(goal: Goal, after: Cost, rank: readonly number[]) {
    if (better(rank, winners[goal])) winners[goal] = { targets: targets.slice(), after, rank };
  }
  function visit(i: number, price: number, shipping: number, changes: number) {
    if (i === rows!.length) {
      if (!changes) return;
      const after = total(price, separate ? shipping : fee(price));
      const shops = subtotals.size;
      // Preserve the one-line winner on equal price. Prefer fewer changes next.
      if (changes >= 2 && after.total < priceLimit) {
        consider("price", after, [after.total, changes, shops]);
      }
      if (now !== null) {
        const end = last(subtotals.keys());
        const day = end ? Number(end.replaceAll("-", "")) : 0;
        if (end && end < lastBefore) consider("earlier", after, [day, after.total, shops, changes]);
        if (shops < original.length)
          consider("together", after, [shops, after.total, day, changes]);
      }
      return;
    }
    const { source, quantity, targets: options } = rows![i];
    for (const offer of options) {
      const oldQty = quantities.get(offer.id) ?? 0;
      if (oldQty + quantity > maxOrderable(offer.availabilityExample)) continue;
      const amount = offer.priceCents * quantity;
      // Adding products can make delivery free. Only the goods are a lower bound.
      if (now === null && price + amount > (winners.price?.after.total ?? priceLimit)) continue;
      const shop = offer.sellerId;
      const old = subtotals.get(shop) ?? 0;
      const rate = rates.get(shop);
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
  const options: Partial<Record<Goal, Candidate>> = {};
  for (const goal of ["price", "earlier", "together"] as const) {
    const winner = winners[goal];
    if (!winner) continue;
    const merged = new Map<string, DemoCartLine>();
    const changes: Change[] = [];
    rows.forEach(({ source, title, quantity }, i) => {
      const target = winner.targets[i];
      const previous = merged.get(target.id);
      if (previous) previous.quantity += quantity;
      else merged.set(target.id, { offerId: target.id, quantity });
      if (source.id !== target.id) changes.push({ source, title, quantity, target });
    });
    const cart = [...merged.values()];
    const keyParts = [
      country,
      separate,
      rows.map((r) => [r.quantity, r.source]),
      changes,
      cart,
      before,
      winner.after,
    ];
    const key =
      goal === "price"
        ? prefix + JSON.stringify(keyParts)
        : priorityPrefix + JSON.stringify([goal, keyParts]);
    options[goal] = { key, cart, changes, before, after: winner.after };
  }
  return options;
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
export type BasketIdea = BasketPlan & { goals: Goal[] };

function selection(cart: DemoCartLine[]) {
  return JSON.stringify(
    cart.map((l) => [l.offerId, l.quantity]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}

function candidates(snapshot: DemoSnapshot, country: BuyerCountry, now: number | null) {
  const single = basketOption(snapshot, country);
  const choices = rankedOptions(snapshot, country, single, now);
  if (!choices.price && single)
    choices.price = {
      key: single.key,
      cart: checkedSwitch(snapshot, country, single.key),
      changes: [
        {
          source: single.source,
          target: single.target,
          title: single.title,
          quantity: single.quantity,
        },
      ],
      before: single.before,
      after: single.after,
    };
  // Bind all proposals (including the cheaper single-switch fallback) to
  // both sets of advertised dates. Another minute can pass without invalidating
  // consent, but a change of window requires a new comparison.
  if (now !== null && snapshot.checkoutPolicy === "separate") {
    const dates = new Map<string, string[]>();
    const offers = new Map(snapshot.offers.map((o) => [o.id, o]));
    const windows = (lines: DemoCartLine[]) =>
      lines.map((l) => {
        const offer = offers.get(l.offerId)!;
        if (!dates.has(offer.sellerId)) {
          const { from, to } = deliveryWindow(now, country, "standaard", offer.rates?.[country]);
          dates.set(offer.sellerId, [from, to]);
        }
        return dates.get(offer.sellerId);
      });
    for (const [goal, choice] of Object.entries(choices)) {
      choice.key =
        priorityPrefix +
        JSON.stringify([goal, choice.key, windows(snapshot.cart), windows(choice.cart)]);
    }
  }
  return choices;
}

/** The same set of offers can solve multiple needs. Show the buyer one action
 * per resulting basket and retain the date-aware key if timing mattered. */
export function basketRecommendations(
  snapshot: DemoSnapshot,
  country: BuyerCountry,
  now: number | null,
): BasketIdea[] {
  if (!snapshot.cart.length || snapshot.operator || snapshot.connectionError) return [];
  const choices = candidates(snapshot, country, now);
  const plans = new Map<string, BasketIdea>();
  for (const goal of ["price", "earlier", "together"] as const) {
    const candidate = choices[goal];
    if (!candidate) continue;
    const { cart, ...plan } = candidate;
    const id = selection(cart);
    const previous = plans.get(id);
    plans.set(id, {
      ...plan,
      goals: [...(previous?.goals ?? []), goal],
      separate: snapshot.checkoutPolicy === "separate",
      original: reviewShops(snapshot, country),
      proposed: reviewShops({ ...snapshot, cart }, country),
    });
  }
  return [...plans.values()];
}

export function basketPlan(snapshot: DemoSnapshot, country: BuyerCountry): BasketPlan | null {
  const idea = basketRecommendations(snapshot, country, null)[0];
  if (!idea) return null;
  const { goals: _goals, ...plan } = idea;
  return plan;
}

/** Re-evaluate the exact suggestion and all affected lines immediately before
 * the one write. Never apply parts of a proposal or customer-provided prices. */
export function checkedBasket(
  snapshot: DemoSnapshot,
  country: BuyerCountry,
  key: string,
  now = Date.now(),
) {
  const timed = key.startsWith(priorityPrefix);
  if (!timed && !key.startsWith(prefix)) return checkedSwitch(snapshot, country, key);
  const choices = candidates(snapshot, country, timed ? now : null);
  const review = Object.values(choices).find((option) => option.key === key);
  if (!review) throw Error(invalid);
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
