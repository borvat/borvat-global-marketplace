export const invoicePreviewScope: "invoice-fee-preview-v1";
export type InvoiceWeek = {
  from: string;
  through: string;
  quantity: number;
  feeCents: number;
};
export type InvoiceReview = {
  scope: typeof invoicePreviewScope;
  state: "review";
};
export type InvoiceUsage =
  | InvoiceReview
  | { scope: typeof invoicePreviewScope; state: "ready"; weeks: InvoiceWeek[] };
export function unresolvedUsage(): InvoiceReview;
export function invoiceWeeks(input: {
  company: string;
  seller: string;
  asOf: number;
  issued: { id: string; order: string; issuedAt: number }[];
}): InvoiceUsage;
