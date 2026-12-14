/** Browser-only rehearsal. The connected store never accepts this history. */
import { COUNTRIES } from "../../../../../packages/markets/index.mjs";
import {
  changeDelivery,
  deliveryState,
  indexDeliveryRates,
  type DeliveryCommand,
  type DeliveryListing,
  type DeliveryState,
} from "../../../../../packages/markets/delivery-rates.mjs";
import type { DemoOffer } from "./demo-adapter";

export type LocalDeliveryAction = { role: "seller" | "admin"; command: DeliveryCommand };
export type OperatorDelivery = DeliveryState & { sellerName: string; mayReview: boolean };
const capacity = 500;

export function localDelivery(offers: DemoOffer[], steps: LocalDeliveryAction[]) {
  const shops = new Map(offers.map((o) => [o.sellerId, o.sellerName]));
  const state = new Map<string, DeliveryState>();
  if (!Array.isArray(steps) || steps.length > capacity) throw Error("DELIVERY_REVIEW_UNAVAILABLE");
  for (const entry of steps) {
    if (!entry || typeof entry !== "object" || Object.keys(entry).length !== 2)
      throw Error("INVALID_DELIVERY_REVIEW");
    const { role, command } = entry;
    if (!command || !shops.has(command.sellerId)) throw Error("INVALID_DELIVERY_SCOPE");
    const k = command.sellerId + "/" + command.country;
    const previous = state.get(k) ?? deliveryState(command.sellerId, command.country);
    state.set(k, changeDelivery(previous, command, role));
  }
  const active: DeliveryListing[] = [];
  const rows: OperatorDelivery[] = [];
  for (const [sellerId, sellerName] of shops)
    for (const country of COUNTRIES) {
      const row = state.get(sellerId + "/" + country) ?? deliveryState(sellerId, country);
      rows.push({ ...row, sellerName, mayReview: !!row.pending });
      if (row.active) active.push({ sellerId, country, rate: row.active });
    }
  const rates = indexDeliveryRates(active, new Set(shops.keys()), "separate");
  return {
    rows,
    // Preserve the combined default until this browser has approved a seller rate.
    // Once enabled, each shop is confirmed separately, even on a return to base.
    ...(rates.size > 0 && { checkoutPolicy: "separate" as const }),
    offers: offers.map(({ rates: _old, ...o }) =>
      rates.has(o.sellerId) ? { ...o, rates: rates.get(o.sellerId) } : o,
    ),
  };
}
export function readDeliveryActions(value: unknown, offers: DemoOffer[]) {
  if (value === undefined) return {};
  try {
    const events = value as LocalDeliveryAction[];
    const { offers: priced, checkoutPolicy } = localDelivery(offers, events);
    return { deliveryActions: events, offers: priced, checkoutPolicy };
  } catch {
    // Keep unrelated receipts and explain the reset before checkout.
    return { deliveryReset: true };
  }
}
