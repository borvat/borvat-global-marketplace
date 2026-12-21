import type { InvoiceIllustration } from "./invoice-tiers.mjs";
export type ExampleOutlet = {
  readonly company: number;
  readonly store: number;
  readonly authority: "delegated" | "own";
  readonly originals: number;
};
export function compareIssuance(
  shops: readonly ExampleOutlet[],
): (InvoiceIllustration & {
  company: number;
  stores: number;
  excluded: number;
})[];
