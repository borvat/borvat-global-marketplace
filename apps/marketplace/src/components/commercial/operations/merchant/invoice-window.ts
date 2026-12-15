import { useEffect, useRef, useState } from "react";
import {
  type InvoicePageInfo,
  type InvoiceReviewWeek,
  type InvoiceWeek,
  type ExportWeek,
  invoiceSummaries,
  invoicePreviewCsv,
  invoicePageScope,
  invoicePageSize,
  invoiceExportSize,
} from "../../../../../../../packages/markets/invoice-usage.mjs";
import { invoiceScale } from "../../../../../../../packages/markets/invoice-tiers.mjs";
import type { Register } from "./invoices";

type Doc = Register["orders"][number];
type Original = InvoiceReviewWeek["originals"][number];
type CsvLine = ExportWeek["originals"][number];
export type PageReader = {
  page: InvoicePageInfo;
  stale: () => void;
  read: <T>(input: Input, signal?: AbortSignal) => Promise<T>;
};
type Window<T> = { total: number; rows: T[] };
type Input = {
  action: "documents" | "originals" | "csv";
  revision: string;
  offset: number;
  query?: string;
  paidOnly?: boolean;
  week?: string;
};
function guard(valid: unknown): asserts valid {
  if (!valid) throw new Error("INCOMPLETE_INVOICE_PAGE");
}
const label = (s: unknown) => typeof s === "string" && !!s.trim();
function checkDocs(rows: Doc[]) {
  const ids = new Set<string>();
  const valid = (item: NonNullable<Doc["invoice"]>) =>
    label(item.id) && Number.isSafeInteger(item.totalCents) && item.totalCents > 0;
  for (const d of rows) {
    guard(
      label(d.order) &&
        !ids.has(d.order) &&
        Number.isSafeInteger(d.created) &&
        d.created >= 0 &&
        label(d.shop) &&
        (d.route === "seller" || d.route === "delegated") &&
        (!d.invoice || valid(d.invoice)) &&
        (!d.credits || (!!d.invoice && Array.isArray(d.credits) && d.credits.every(valid))),
    );
    ids.add(d.order);
  }
}

export function checkOverview(r: Register) {
  const { page, orders } = r;
  guard(Array.isArray(orders) && orders.length <= invoicePageSize);
  checkDocs(orders);
  if (page === undefined) return;
  guard(
    page?.scope === invoicePageScope &&
      /^[a-f0-9]{64}$/.test(page.revision) &&
      Number.isSafeInteger(page.total) &&
      page.total > invoicePageSize &&
      orders.length === invoicePageSize &&
      Array.isArray(page.exportWeeks) &&
      new Set(page.exportWeeks).size === page.exportWeeks.length,
  );
  const weeks = invoiceSummaries(r.usage);
  if (!weeks) guard(r.usage?.state === "review" && !page.exportWeeks.length);
  else
    guard(
      weeks.reduce((n, w) => n + w.quantity, 0) <= page.total &&
        page.exportWeeks.every((from) => weeks.some((w) => w.from === from && w.quantity > 0)),
    );
}

async function windowRead<T extends Doc | Original | CsvLine>(
  read: PageReader["read"],
  input: Input,
  max: number,
  signal?: AbortSignal,
): Promise<Window<T>> {
  const data = await read<Window<T> & Input & { scope: string }>(input, signal);
  const { action, revision, offset, week, query, paidOnly } = input;
  const { total, rows } = data;
  const limit = action === "csv" ? invoiceExportSize : invoicePageSize;
  guard(
    data.scope === invoicePageScope &&
      data.revision === revision &&
      data.offset === offset &&
      data.action === action &&
      data.week === week &&
      Number.isSafeInteger(total) &&
      total >= 0 &&
      total <= max &&
      (!offset || offset < total) &&
      Array.isArray(rows) &&
      rows.length === Math.min(limit, total - offset),
  );
  if (!query && !paidOnly) guard(total === max);
  if (action === "documents") checkDocs(rows as Doc[]);
  if (action === "originals") {
    const seen = new Set<string>();
    let last = 0;
    for (const [i, row] of (rows as Original[]).entries()) {
      guard(
        label(row.order) &&
          label(row.id) &&
          !seen.has(row.id) &&
          Number.isSafeInteger(row.position) &&
          row.position > last &&
          row.position <= max &&
          row.rateCents ===
            invoiceScale.find((b) => b.through === null || row.position <= b.through)?.rateCents &&
          (!paidOnly || row.rateCents > 0) &&
          (query || row.position === offset + i + 1 + (paidOnly ? 10 : 0)),
      );
      seen.add(row.id);
      last = row.position;
    }
    if (!query && paidOnly) guard(total === Math.max(0, max - 10));
  }
  return { total, rows };
}

// The leading document page comes with the overview. Ignore late replies
// after navigation, a different filter, a shop change or unmount.
export function useInvoiceWindow<T extends Doc | Original>(
  reader: PageReader | undefined,
  offset: number,
  query: string,
  week?: InvoiceWeek,
  paidOnly?: boolean,
  open = true,
) {
  const revision = reader?.page.revision,
    read = reader?.read,
    stale = reader?.stale;
  const max = week?.quantity ?? reader?.page.total ?? 0;
  const key =
    revision && open && (week || query || offset)
      ? JSON.stringify({
          action: week ? "originals" : "documents",
          revision,
          offset,
          query,
          ...(week ? { week: week.from, paidOnly: !!paidOnly } : {}),
        })
      : "";
  const [result, set] = useState<{ key: string; value: Window<T> }>();
  useEffect(() => {
    if (!key || !read) return;
    const controller = new AbortController();
    const args: Input = JSON.parse(key);
    const id = window.setTimeout(
      () => {
        windowRead<T>(read, args, max, controller.signal)
          .then((value) => {
            if (!controller.signal.aborted) set({ key, value });
          })
          .catch(() => {
            if (!controller.signal.aborted) stale?.();
          });
      },
      args.query ? 160 : 0,
    );
    return () => {
      controller.abort();
      window.clearTimeout(id);
    };
  }, [key, stale, max, read]);
  if (!key) return null;
  return result?.key === key ? result.value : undefined;
}

// A stale or incomplete download is discarded in memory, including when
// the component unmounts while a request is in flight.
export function useWeekDownload(week: InvoiceWeek, reader: PageReader | undefined) {
  const [progress, set] = useState<number | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    return () => {
      request.current?.abort();
    };
  }, [reader?.page.revision, week.from]);
  async function download(local: string | null) {
    if (progress !== null || request.current) return;
    const turn = new AbortController();
    let csv = local;
    if (reader) {
      request.current = turn;
      set(0);
      try {
        const originals: CsvLine[] = [];
        while (originals.length < week.quantity) {
          const { rows } = await windowRead<CsvLine>(
            reader.read,
            {
              action: "csv",
              revision: reader.page.revision,
              offset: originals.length,
              week: week.from,
            },
            week.quantity,
            turn.signal,
          );
          if (turn.signal.aborted) return;
          originals.push(...rows);
          set(originals.length);
        }
        csv = invoicePreviewCsv({ ...week, originals });
        guard(csv);
      } catch {
        if (!turn.signal.aborted) reader.stale();
        return;
      } finally {
        if (request.current === turn) request.current = null;
        if (!turn.signal.aborted) set(null);
      }
    }
    if (!csv || turn.signal.aborted) return;
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "BORVAT-TEST-" + week.from + ".csv";
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function cancel() {
    request.current?.abort();
    request.current = null;
    set(null);
  }
  return { download, progress, cancel };
}
