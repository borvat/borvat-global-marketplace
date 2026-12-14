/** Curated test gifts, priced as a single pack ordered on its own.
 * The seller's current standard tariff is part of every candidate's price.
 * A date matches only if the entire estimate fits. No shipping guarantee.
 */
import type { BuyerCountry } from "../../../../../packages/markets/index.mjs";
import { onePack, type PackEstimate } from "./one-pack";
import type { DemoOffer } from "./demo-adapter";

export const interests = ["music", "play", "away", "relax", "home", "kitchen"] as const;
export type GiftInterest = (typeof interests)[number];
const themed: Record<GiftInterest, readonly string[]> = {
  music: ["prd_015", "prd_017"],
  play: ["prd_021", "prd_022"],
  away: ["prd_025", "prd_026", "prd_018", "prd_017", "prd_015"],
  relax: ["prd_019", "prd_020", "prd_024", "prd_013"],
  home: ["prd_010", "prd_011", "prd_012", "prd_013"],
  kitchen: ["prd_011", "prd_025", "prd_028", "prd_030"],
};
export const giftIds = Array.from(new Set(interests.flatMap((key) => themed[key])));
export const giftParams = ["interest", "budget", "until"] as const;

export type GiftFilters = {
  interest: GiftInterest | null;
  budgetCents: number | null;
  until: string | null;
  invalid: boolean;
};
export type GiftEstimate = PackEstimate;

/** Parse user input without rounding fractional cents or guessing grouping. */
export function giftBudget(raw: string) {
  const input = raw.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
  const parts = /^([0-9]{1,7})(?:[,.٫]([0-9]{1,2}))?$/.exec(input);
  if (!parts) return null;
  const cents = Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0"));
  return cents > 0 ? cents : null;
}
export function budgetAmount(cents: number, separator = ".") {
  const rest = cents % 100;
  return String(Math.floor(cents / 100)) + (rest ? separator + String(rest).padStart(2, "0") : "");
}
export function giftDate(raw: string) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(raw)) return null;
  const date = Date.parse(raw + "T12:00:00Z");
  return Number.isFinite(date) && new Date(date).toISOString().slice(0, 10) === raw ? raw : null;
}
export function giftFilters(params: URLSearchParams): GiftFilters {
  const value = params.get("interest"),
    limit = params.get("budget"),
    day = params.get("until");
  const interest = interests.find((k) => k === value) ?? null;
  const budgetCents = limit ? giftBudget(limit) : null,
    until = day ? giftDate(day) : null;
  return {
    interest,
    budgetCents,
    until,
    invalid:
      giftParams.some((k) => params.getAll(k).length > 1) ||
      !!((value && !interest) || (limit && !budgetCents) || (day && !until)),
  };
}

export function giftEstimates(
  offers: readonly DemoOffer[],
  country: BuyerCountry,
  filters: GiftFilters,
  now: number | null,
) {
  const results = new Map<string, GiftEstimate>();
  if (filters.invalid || (filters.until && now === null)) return results;
  const included = new Set(filters.interest ? themed[filters.interest] : giftIds);
  for (const offer of offers) {
    if (!included.has(offer.productId)) continue;
    const estimate = onePack(offer, country, now);
    if (!estimate) continue;
    if (filters.budgetCents !== null && estimate.totalCents > filters.budgetCents) continue;
    if (filters.until && (!estimate.arrival || estimate.arrival.to > filters.until)) continue;
    results.set(offer.id, estimate);
  }
  return results;
}
