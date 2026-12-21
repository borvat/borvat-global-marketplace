type ReceiptWeek = {
  from: string;
  through: string;
  due: string;
  count: number;
  parcels: number;
  grossCents: number;
  feeCents: number;
  offsetCents: number;
  remainingCents: number;
};

type Summary = {
  schema: "borvat.test-settlement.v1";
  simulation: true;
  currency: "EUR";
  basis: "customer-delivery";
  timeZone: "Europe/Amsterdam";
  seller: string;
  company: string;
  asOf: number;
  next: string;
  blocked: boolean;
  upcomingCents: number | null;
  laterCents: number | null;
  paidCents: number;
  creditedCents: number;
  restoredCents: number;
  heldCents: number;
  shortfallCents: number;
  claims: readonly { status: string; amountCents: number }[];
  weeks: readonly ReceiptWeek[];
};
export type HoldImpact = {
  nextCents: number;
  laterCents: number;
  uncoveredCents: number;
  uncoveredPriorCents: number;
  weeks: (ReceiptWeek & {
    eligible: boolean;
    priorCents: number;
    forecastDay: string | null;
    heldCents: number;
  })[];
} | null;
export function isHeld(status: string): boolean;
export function explainHolds(s: Summary): HoldImpact;
export function weeklyCSV(s: Summary): string | null;
