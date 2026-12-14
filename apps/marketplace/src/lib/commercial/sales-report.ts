import { z } from "zod";
import type { BuyerCountry } from "../../../../../packages/markets/index.mjs";
import type { CalculationState } from "./server-adapter";

export const calculationLabels: Record<CalculationState | "unconfigured", string> = {
  invoice: "Factuur ontbreekt nog",
  cancelled: "Bestelling vervallen",
  review: "Controleer de bedragen en documenten",
  receipt: "Ontvangstboeking ontbreekt nog",
  payment: "Geen bevestiging van de betaalsimulator",
  return: "Retour aangemeld",
  credit: "Creditnota ontbreekt nog",
  provider: "Terugbetaling nog te bevestigen",
  refund: "Terugbetaling nog te boeken",
  matched: "Testbedragen komen overeen",
  unconfigured: "Geen testvoorwaarden",
};
const country = z.enum(["NL", "BE", "DE", "FR"]);
const count = z.number().int().safe().nonnegative();
const fields = {
  itemsCents: count,
  shippingCents: count,
  invoiceCents: count,
  creditCents: count,
  creditShippingCents: count,
  grossFeeCents: count,
  reversedFeeCents: count,
  netFeeCents: count,
  residualCents: count,
};
const moneyKeys = Object.keys(fields) as (keyof typeof fields)[];
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((key) => {
    const day = Date.parse(key + "T00:00:00Z");
    return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === key;
  });
const identity = {
  order: z.string().regex(/^BVT-TEST-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/),
  date,
  country,
};
const sale = z
  .object({
    ...identity,
    ...fields,
    state: z.literal("matched"),
    version: z.string().regex(/^LAB-[A-Z0-9-]{1,48}$/),
    itemsBps: count.max(10000),
  })
  .strict();
const excluded = z
  .object({
    ...identity,
    state: z.enum([
      "invoice",
      "cancelled",
      "review",
      "receipt",
      "payment",
      "return",
      "credit",
      "provider",
      "refund",
      "unconfigured",
    ]),
  })
  .strict();
const schema = z
  .object({
    schema: z.literal("borvat.test-sales.v1"),
    simulation: z.literal(true),
    currency: z.literal("EUR"),
    basis: z.literal("order-created"),
    timeZone: z.literal("Europe/Amsterdam"),
    seller: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/),
    country: country.nullable(),
    from: date,
    through: date,
    counts: z
      .object({
        matched: count,
        pending: count,
        review: count,
        cancelled: count,
        unconfigured: count,
      })
      .strict(),
    totals: z.object(fields).strict(),
    rows: z.array(z.union([sale, excluded])).max(5000),
    asOf: z.string().datetime(),
    revision: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();
export type SalesReport = z.infer<typeof schema>;
export type SalesRow = SalesReport["rows"][number];
export type ReportFilter = {
  seller: string;
  country: BuyerCountry | null;
  from: string;
  through: string;
};
export type SalesGroup = keyof SalesReport["counts"];
export function salesGroup(state: SalesRow["state"]): SalesGroup {
  return state === "matched" ||
    state === "review" ||
    state === "unconfigured" ||
    state === "cancelled"
    ? state
    : "pending";
}
export function salesInterval(now: Date, previous = false) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Amsterdam",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")!.value);
  const month = Number(parts.find((p) => p.type === "month")!.value) - Number(previous);
  const iso = (m: number, d: number) => new Date(Date.UTC(year, m, d)).toISOString().slice(0, 10);
  return { from: iso(month - 1, 1), through: iso(month, 0) };
}
export function validSalesDates(scope: ReportFilter) {
  if (!date.safeParse(scope.from).success || !date.safeParse(scope.through).success) return false;
  const span = Date.parse(scope.through) - Date.parse(scope.from);
  return (
    scope.from >= "1970-01-01" && scope.through <= "9998-12-31" && span >= 0 && span < 31 * 86400000
  );
}

const invalid = () => {
  throw Error("SALES_REPORT_UNAVAILABLE");
};
/** Rows with unfinished or missing evidence must carry no amounts, even in a download. */
export function readSales(raw: unknown, scope: ReportFilter): SalesReport {
  const checked = schema.safeParse(raw);
  if (!checked.success) return invalid();
  const v = checked.data;
  if (
    !validSalesDates(scope) ||
    v.seller !== scope.seller ||
    v.country !== scope.country ||
    v.from !== scope.from ||
    v.through !== scope.through
  )
    return invalid();
  const counts = { matched: 0, pending: 0, review: 0, cancelled: 0, unconfigured: 0 };
  const orders = new Set<string>();
  const totals = { ...v.totals };
  for (const row of v.rows) {
    if (
      orders.has(row.order) ||
      row.date < v.from ||
      row.date > v.through ||
      (v.country && row.country !== v.country)
    )
      return invalid();
    orders.add(row.order);
    counts[salesGroup(row.state)]++;
    if (row.state !== "matched") continue;
    if (
      row.itemsCents + row.shippingCents !== row.invoiceCents ||
      row.creditShippingCents > row.shippingCents ||
      row.creditCents < row.creditShippingCents ||
      row.grossFeeCents - row.reversedFeeCents !== row.netFeeCents ||
      row.invoiceCents - row.creditCents - row.netFeeCents !== row.residualCents
    )
      return invalid();
    for (const key of moneyKeys) {
      totals[key] -= row[key];
      if (totals[key] < 0) return invalid();
    }
  }
  if (
    moneyKeys.some((k) => totals[k] !== 0) ||
    (Object.keys(counts) as SalesGroup[]).some((k) => counts[k] !== v.counts[k])
  )
    return invalid();
  return v;
}

// Closed vocabulary with no arbitrary text columns. Semicolon-delimited UTF-8
// for spreadsheets in the launch markets. Monetary fields are integer EUR cents.
export function salesCsv(report: SalesReport) {
  const value = readSales(report, report);
  const header = [
    "scope",
    "seller",
    "period_start",
    "period_end",
    "snapshot_utc",
    "revision",
    "order_date",
    "order_id",
    "destination",
    "state",
    "currency",
    "example_terms",
    "goods_bps",
    "goods_cents",
    "shipping_cents",
    "invoice_cents",
    "credit_cents",
    "credited_shipping_cents",
    "fee_cents",
    "reversed_fee_cents",
    "net_fee_cents",
    "example_remainder_cents",
  ];
  const lines = value.rows.map((row) => [
    "TEST_ONLY",
    value.seller,
    value.from,
    value.through,
    value.asOf,
    value.revision,
    row.date,
    row.order,
    row.country,
    row.state,
    value.currency,
    ...(row.state === "matched"
      ? [row.version, row.itemsBps, ...moneyKeys.map((k) => row[k])]
      : Array.from({ length: moneyKeys.length + 2 }, () => "")),
  ]);
  return (
    "\uFEFF" +
    [header, ...lines]
      .map((row) =>
        row
          .map((cell) => {
            const raw = String(cell);
            if (raw && !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(raw)) return invalid();
            return raw;
          })
          .join(";"),
      )
      .join("\r\n") +
    "\r\n"
  );
}
