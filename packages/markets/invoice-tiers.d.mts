export type InvoiceTier = {
  readonly from: number;
  readonly through: number | null;
  readonly rateCents: number;
};
export const invoiceScale: readonly InvoiceTier[];
export type InvoiceIllustration = {
  quantity: number;
  feeCents: number;
  nextCents: number;
  rows: (InvoiceTier & { count: number; amountCents: number })[];
};
export function previewInvoiceTiers(quantity: number): InvoiceIllustration;
