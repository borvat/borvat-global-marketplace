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
import { useMerchant } from "./format";

type Doc = Register["orders"][number];
type Original = InvoiceReviewWeek["originals"][number];
type CsvLine = ExportWeek["originals"][number];
export type PageReader = {
  page: InvoicePageInfo;
  stale: () => void;
  read: <T>(input: Input) => Promise<T>;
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
): Promise<Window<T>> {
  const data = await read<Window<T> & Input & { scope: string }>(input);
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
    let current = true;
    const args: Input = JSON.parse(key);
    const id = window.setTimeout(
      () => {
        windowRead<T>(read, args, max)
          .then((value) => {
            if (current) set({ key, value });
          })
          .catch(() => {
            if (current) stale?.();
          });
      },
      args.query ? 160 : 0,
    );
    return () => {
      current = false;
      window.clearTimeout(id);
    };
  }, [key, stale, max, read]);
  if (!key) return null;
  return result?.key === key ? result.value : undefined;
}

export function InvoicePager({
  name,
  total,
  offset,
  move,
  disabled = false,
}: {
  name: "invoice-check" | "invoice-docs";
  total: number;
  offset: number;
  move: (n: number) => void;
  disabled?: boolean;
}) {
  const { t } = useMerchant();
  const pages = Math.ceil(total / invoicePageSize);
  if (total <= invoicePageSize) return null;
  return (
    <div className="md-spread md-invoice-pages">
      <button
        type="button"
        className="md-outline"
        data-testid={name + "-prev"}
        disabled={disabled || !offset}
        onClick={() => move(offset - invoicePageSize)}
      >
        {t("invoicePrev")}
      </button>
      <span role="status" data-testid={name + "-range"}>
        <bdi dir="ltr">
          {offset + 1}–{Math.min(offset + invoicePageSize, total)} / {total}
        </bdi>
      </span>
      {pages > 2 && (
        <form
          className="md-invoice-jump"
          key={offset + "-" + total}
          onSubmit={(event) => {
            event.preventDefault();
            const input = event.currentTarget.elements.namedItem("page") as HTMLInputElement;
            const n = Number(input.value);
            if (!disabled && Number.isSafeInteger(n) && n >= 1 && n <= pages)
              move((n - 1) * invoicePageSize);
          }}
        >
          <label>
            {t("invoicePage")}
            <input
              data-testid={name + "-page"}
              name="page"
              className="md-field"
              type="number"
              step={1}
              required
              inputMode="numeric"
              min={1}
              max={pages}
              disabled={disabled}
              defaultValue={offset / invoicePageSize + 1}
            />
            <bdi dir="ltr">/ {pages}</bdi>
          </label>
          <button
            type="submit"
            className="md-outline"
            disabled={disabled}
            data-testid={name + "-go"}
          >
            {t("invoiceGo")}
          </button>
        </form>
      )}
      <button
        type="button"
        className="md-outline"
        data-testid={name + "-next"}
        disabled={disabled || offset + invoicePageSize >= total}
        onClick={() => move(offset + invoicePageSize)}
      >
        {t("invoiceNext")}
      </button>
    </div>
  );
}

// A stale or incomplete download is discarded in memory, including when
// the component unmounts while a request is in flight.
export function useWeekDownload(week: InvoiceWeek, reader: PageReader | undefined) {
  const [progress, set] = useState<number | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    return () => {
      generation.current++;
    };
  }, [reader?.page.revision, week.from]);
  async function download(local: string | null) {
    if (progress !== null) return;
    const turn = ++generation.current;
    let csv = local;
    if (reader) {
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
          );
          if (generation.current !== turn) return;
          originals.push(...rows);
          set(originals.length);
        }
        csv = invoicePreviewCsv({ ...week, originals });
        guard(csv);
      } catch {
        if (generation.current === turn) reader.stale();
        return;
      } finally {
        if (generation.current === turn) set(null);
      }
    }
    if (!csv || turn !== generation.current) return;
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "BORVAT-TEST-" + week.from + ".csv";
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  return { download, progress };
}
