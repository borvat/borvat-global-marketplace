export type CheckoutPolicy = "separate" | "combined";
export function isCheckoutPolicy(policy: unknown): policy is CheckoutPolicy;
export const SHIPPING_POLICY: "borvat-eur-test-v1";
export const SHIPPING_METHODS: Readonly<{
  standaard: Readonly<{
    id: "standaard";
    priceCents: number;
    freeFromCents: number;
    deliveryDays: string;
  }>;
  express: Readonly<{
    id: "express";
    priceCents: number;
    freeFromCents: null;
    deliveryDays: string;
  }>;
}>;
export function shippingCents(
  method: keyof typeof SHIPPING_METHODS,
  subtotalCents: number,
): number;
