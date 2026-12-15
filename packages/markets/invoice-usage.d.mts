export const invoicePreviewScope: "invoice-fee-preview-v1";
export const invoicePageScope: "invoice-register-pages-v1";
export const invoicePageSize: 50;
export const invoiceExportSize: 250;
export type InvoicePageInfo = {
  scope: typeof invoicePageScope;
  revision: string;
  total: number;
  exportWeeks: string[];
};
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
export type RegisterEntry = {
  order: string;
  created: number;
  route: "delegated" | "seller";
  invoice?: { id: string };
  issuedAt?: number;
};
export type InvoiceReviewWeek = InvoiceWeek & {
  originals: {
    id: string;
    order: string;
    position: number;
    rateCents: number;
  }[];
};
export function reviewInvoiceWeeks(
  usage: InvoiceUsage,
  orders: RegisterEntry[],
): InvoiceReviewWeek[] | null;
export function invoiceSummaries(usage: InvoiceUsage): InvoiceWeek[] | null;
export type ExportWeek = InvoiceWeek & {
  originals: Omit<InvoiceReviewWeek["originals"][number], "order">[];
};
export function exportableInvoiceWeek(week: ExportWeek): boolean;
export function invoicePreviewCsv(week: ExportWeek): string | null;
