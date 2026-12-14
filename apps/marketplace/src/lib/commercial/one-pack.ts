import type { BuyerCountry } from "../../../../../packages/markets/index.mjs";
import { deliveryPrice } from "../../../../../packages/markets/delivery-rates.mjs";
import {
  deliveryWindow,
  type DeliveryWindow,
} from "../../../../../packages/markets/delivery-calendar.mjs";
import type { DemoOffer } from "./demo-adapter";

export type PackEstimate = {
  totalCents: number;
  shippingCents: number;
  arrival: DeliveryWindow | null;
};

/** One available retail pack ordered alone. Basket totals are always
 * calculated separately because combining lines can change the tariff. */
export function onePack(
  offer: DemoOffer,
  country: BuyerCountry,
  at: number | null,
): PackEstimate | null {
  if (
    offer.state !== "published" ||
    (offer.countries && !offer.countries.includes(country)) ||
    !Number.isSafeInteger(offer.availabilityExample) ||
    offer.availabilityExample < 1 ||
    !Number.isSafeInteger(offer.priceCents) ||
    offer.priceCents < 0
  )
    return null;
  const rate = offer.rates?.[country];
  const shippingCents = deliveryPrice("standaard", offer.priceCents, rate);
  const totalCents = offer.priceCents + shippingCents;
  if (!Number.isSafeInteger(totalCents)) return null;
  const arrival = at === null ? null : deliveryWindow(at, country, "standaard", rate);
  return { totalCents, shippingCents, arrival };
}
