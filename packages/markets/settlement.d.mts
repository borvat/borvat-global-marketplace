export const SETTLEMENT_ZONE: "Europe/Amsterdam";
export const NO_RETURN_DAYS: 20;
export function shopDay(ms: number): string;
export function deliveryWeek(receivedAt: number): {
  from: string;
  through: string;
  due: string;
};
export function nextWednesday(ms: number): string;
export function holdDeadline(openedAt: number): number;
export type Claim = {
  id: string;
  openedAt: number | null;
  amountCents: number;
  status: "open" | "transit" | "dispute" | "received" | "review" | "credited";
  credit?: string;
  feeRestoredCents?: number;
};
export type ShopIdentity = { seller: string; company: string; currency: "EUR" };
export type Sale = ShopIdentity & {
  order: string;
  createdAt: number;
  state: "matched" | "pending" | "review";
  grossCents: number;
  feeCents: number;
  parts: {
    parcel: string;
    receivedAt: number | null;
    reportedAt?: number;
    method?: "home" | "ready" | "collection";
    correctedFrom?: number;
    reviewStarted?: number;
    awaitingEvidence?: true;
    grossCents: number;
    feeCents: number;
  }[];
  claims: Claim[];
};
export function settlement(input: {
  seller: string;
  company: string;
  asOf: number;
  sales: Sale[];
  transfers?: (ShopIdentity & {
    reference: string;
    at: number;
    amountCents: number;
  })[];
}): unknown;
