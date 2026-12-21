/**
 * BORVAT sourcing landed-cost / profitability estimate.
 *
 * Missing inputs are never treated as zero: if freight, duty, insurance,
 * handling, warehousing, fees or target sale price are unknown, the
 * estimate is «غير مثبت» and no profit/margin is shown. An explicit 0 is
 * a confirmed zero and counts. This is an estimate for review only; it
 * creates no supplier contact, reservation, order or payment.
 */
export const SOURCING_ORDER_ENABLED = false;

export interface SourcingLotEstimateInput {
  unitPriceCents?: number | null;
  freightCentsPerUnit?: number | null;
  dutyCentsPerUnit?: number | null;
  insuranceCentsPerUnit?: number | null;
  handlingCentsPerUnit?: number | null;
  warehousingCentsPerUnit?: number | null;
  platformFeeCentsPerUnit?: number | null;
  paymentFeeCentsPerUnit?: number | null;
  targetSalePriceCents?: number | null;
  moq?: number | null;
  readyStockQuantity?: number | null;
  certificateStatus?: string | null;
  evidenceVerifiedCount?: number | null;
  evidenceTotalCount?: number | null;
}

export type SourcingMissing =
  | "unit_price"
  | "freight"
  | "duty"
  | "insurance"
  | "handling"
  | "warehousing"
  | "platform_fee"
  | "payment_fee"
  | "target_sale_price";

export interface SourcingEstimate {
  proven: boolean;
  label: "تقدير" | "غير مثبت";
  missing: SourcingMissing[];
  landedCostCents: number | null;
  profitCentsPerUnit: number | null;
  marginPercent: number | null;
  readyForSeller: boolean;
  reasons: string[];
  canOrder: false;
}

const valid = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 2147483647;

export function estimateSourcingLot(input: SourcingLotEstimateInput): SourcingEstimate {
  const fields: Array<[SourcingMissing, number | null | undefined]> = [
    ["unit_price", input.unitPriceCents],
    ["freight", input.freightCentsPerUnit],
    ["duty", input.dutyCentsPerUnit],
    ["insurance", input.insuranceCentsPerUnit],
    ["handling", input.handlingCentsPerUnit],
    ["warehousing", input.warehousingCentsPerUnit],
    ["platform_fee", input.platformFeeCentsPerUnit],
    ["payment_fee", input.paymentFeeCentsPerUnit],
    ["target_sale_price", input.targetSalePriceCents],
  ];
  const missing = fields.filter(([, value]) => !valid(value)).map(([key]) => key);
  const reasons: string[] = [];
  if (!valid(input.moq) || input.moq === 0) reasons.push("moq_unproven");
  if (!valid(input.readyStockQuantity)) reasons.push("ready_stock_unproven");
  if (valid(input.moq) && valid(input.readyStockQuantity) && input.readyStockQuantity < input.moq) {
    reasons.push("ready_stock_below_moq");
  }
  if (input.certificateStatus !== "verified") reasons.push("certificate_unproven");
  const countsGiven =
    input.evidenceVerifiedCount !== undefined || input.evidenceTotalCount !== undefined;
  const complete =
    !countsGiven ||
    (valid(input.evidenceTotalCount) &&
      input.evidenceTotalCount > 0 &&
      input.evidenceTotalCount === input.evidenceVerifiedCount);
  if (!complete) reasons.push("incomplete_evidence");
  if (!SOURCING_ORDER_ENABLED) reasons.push("ordering_disabled");

  if (missing.length > 0) {
    return {
      proven: false,
      label: "غير مثبت",
      missing,
      landedCostCents: null,
      profitCentsPerUnit: null,
      marginPercent: null,
      readyForSeller: false,
      reasons,
      canOrder: false,
    };
  }

  const landed =
    (input.unitPriceCents ?? 0) +
    (input.freightCentsPerUnit ?? 0) +
    (input.dutyCentsPerUnit ?? 0) +
    (input.insuranceCentsPerUnit ?? 0) +
    (input.handlingCentsPerUnit ?? 0) +
    (input.warehousingCentsPerUnit ?? 0);
  const profit =
    (input.targetSalePriceCents ?? 0) -
    landed -
    (input.platformFeeCentsPerUnit ?? 0) -
    (input.paymentFeeCentsPerUnit ?? 0);
  // Inbound values are non-negative PostgreSQL integers. Use exact cents
  // and symmetric half-up rounding, including when a lot loses money.
  const price = input.targetSalePriceCents ?? 0;
  let margin: number | null = null;
  if (price > 0) {
    const scale = BigInt(price);
    const points = (BigInt(Math.abs(profit)) * 10000n + scale / 2n) / scale;
    margin = (Math.sign(profit) * Number(points)) / 100;
  }

  return {
    proven: true,
    label: "تقدير",
    missing: [],
    landedCostCents: landed,
    profitCentsPerUnit: profit,
    marginPercent: margin,
    readyForSeller:
      complete &&
      valid(input.moq) &&
      input.moq > 0 &&
      valid(input.readyStockQuantity) &&
      input.readyStockQuantity >= input.moq &&
      input.certificateStatus === "verified",
    reasons,
    canOrder: false,
  };
}

export function formatEuroCents(cents: number | null | undefined): string {
  if (typeof cents !== "number" || !Number.isSafeInteger(cents)) return "غير مثبت";
  const abs = BigInt(Math.abs(cents));
  return `${cents < 0 ? "-" : ""}€${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
}
