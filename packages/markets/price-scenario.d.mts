export type PriceAssumptions = Readonly<{
  purchaseCents: number;
  shippingCents: number;
  storageCents: number;
  returnsCents: number;
  otherCents: number;
  feeBase: "gross" | "net";
  feeBps: number;
  vatBps: number;
  targetBps: number;
}>;
export type PackProjection = Readonly<{
  priceCents: number;
  netCents: number;
  vatCents: number;
  feeCents: number;
  costCents: number;
  profitCents: number;
  marginBps: number | null;
  meets: boolean;
}>;
export type PriceScenario = Readonly<
  { current: PackProjection } & (
    | { minimum: PackProjection; reason: null }
    | { minimum: null; reason: "unreachable" | "outOfRange" | "noCostBasis" }
  )
>;
export function priceScenario(
  input: PriceAssumptions,
  priceCents: number,
): PriceScenario;
