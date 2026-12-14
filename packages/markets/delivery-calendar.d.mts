import type { BuyerCountry } from "./index.mjs";
import type { DeliveryService, DeliveryRate } from "./delivery-rates.mjs";
export type DeliveryWindow = Readonly<{
  calendar: "destination-test-v1";
  quotedAt: number;
  dispatch: string;
  from: string;
  to: string;
}>;
export function deliveryWindow(
  now: number,
  country: BuyerCountry,
  service: DeliveryService,
  rate?: DeliveryRate,
): DeliveryWindow;
export function validWindow(
  value: unknown,
  country: BuyerCountry,
  service: DeliveryService,
  rate?: DeliveryRate,
): value is DeliveryWindow;
