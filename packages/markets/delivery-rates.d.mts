import type { BuyerCountry } from "./index.mjs";
import type { CheckoutPolicy, SHIPPING_METHODS } from "./delivery.mjs";
export const RATE_CONTRACT: "borvat-test-seller-rates-v1";
export const BASE_PROFILE: "base";
export type ProfileId = "base" | "light" | "regional" | "large" | "included";
export type DeliveryRate = Readonly<{ id: ProfileId; revision: number }>;
export type RateMap = Readonly<Partial<Record<BuyerCountry, DeliveryRate>>>;
export type MethodRule = Readonly<{
  priceCents: number;
  freeFromCents: number | null;
  minDays: number;
  maxDays: number;
}>;
export type DeliveryProfile = Readonly<{
  cutoffHour: number;
  standaard: MethodRule;
  express: MethodRule | null;
}>;
export type DeliveryService = keyof typeof SHIPPING_METHODS;
export type RateScope = { sellerId: string; country: BuyerCountry };
export type DeliveryListing = RateScope & { rate: DeliveryRate };
export type ReviewAction = "propose" | "withdraw" | "approve" | "decline";
export type DeliveryCommand = RateScope & {
  version: number;
  action: ReviewAction;
  profileId: ProfileId;
};
export type DeliveryState = RateScope & {
  version: number;
  active?: DeliveryRate;
  pending?: ProfileId;
  lastAction?: ReviewAction;
};
export const PROFILE_IDS: readonly ProfileId[];
export const DELIVERY_PROFILES: Readonly<Record<ProfileId, DeliveryProfile>>;
export function isProfile(id: unknown): id is ProfileId;
export function isRate(value: unknown): value is DeliveryRate;
export function sameRate(a: unknown, b: unknown): boolean;
export function deliveryProfile(rate?: DeliveryRate): DeliveryProfile;
export function deliveryMethod(
  service: DeliveryService,
  rate?: DeliveryRate,
): MethodRule;
export function deliveryPrice(
  service: DeliveryService,
  subtotal: number,
  rate?: DeliveryRate,
): number;
export function deliveryState(
  sellerId: string,
  country: BuyerCountry,
): DeliveryState;
export function changeDelivery(
  state: DeliveryState,
  input: DeliveryCommand,
  role: "admin" | "seller",
): DeliveryState;
export function indexDeliveryRates(
  entries: DeliveryListing[],
  sellerIds: ReadonlySet<string>,
  policy: CheckoutPolicy,
): Map<string, RateMap>;
