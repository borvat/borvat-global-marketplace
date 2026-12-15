import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Download, ReceiptText } from "lucide-react";
import { previewInvoiceTiers } from "../../../../../../../packages/markets/invoice-tiers.mjs";
import {
  type InvoiceUsage,
  type InvoiceReviewWeek,
  type RegisterEntry,
  invoicePreviewCsv,
  reviewInvoiceWeeks,
} from "../../../../../../../packages/markets/invoice-usage.mjs";
import { useMerchant } from "./format";

export function InvoicePricing({
  usage,
  orders,
  showOrder,
}: {
  usage: InvoiceUsage;
  orders: RegisterEntry[];
  showOrder: (id: string) => void;
}) {
  const { t, date, money, language } = useMerchant();
  const range = useMemo(
    () =>
      new Intl.DateTimeFormat(language, {
        timeZone: "Europe/Amsterdam",
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    [language],
  );
  const [picked, select] = useState("");
  const [sample, change] = useState("");
  const weeks = useMemo(() => reviewInvoiceWeeks(usage, orders), [usage, orders]);
  const week =
    weeks?.find((x) => x.from === picked) ?? weeks?.find((x) => x.quantity) ?? weeks?.[0];
  const title = (
    <h2 className="md-heading">
      <ReceiptText size={20} aria-hidden />
      {t("pricingTitle")}
      <span>{t("pricingBadge")}</span>
    </h2>
  );
  if (!weeks || !week)
    return (
      <section className="md-paper" data-testid="invoice-usage-review">
        {title}
        <p className="md-muted" role="status">
          {t("pricingReview")}
        </p>
      </section>
    );
  const v = previewInvoiceTiers(week.quantity);
  const price = (n: number) => (n ? money(n) : t("pricingFree"));
  const input = sample
    .trim()
    .replace(/[٠-٩]/gu, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/gu, (d) => String(d.charCodeAt(0) - 1776));
  const example =
    /^\d{1,7}$/.test(input) && Number(input) <= 1_000_000
      ? previewInvoiceTiers(Number(input))
      : null;
  return (
    <section className="md-paper md-invoice-pricing" data-testid="invoice-usage">
      <div className="md-spread">
        {title}
        <label>
          {t("pricingWeek")}
          <select
            className="md-field"
            data-testid="invoice-week"
            value={week.from}
            onChange={(event) => {
              select(event.target.value);
              change("");
            }}
          >
            {weeks.map((x) => (
              <option key={x.from} value={x.from}>
                {range.formatRange(
                  new Date(x.from + "T12:00:00Z"),
                  new Date(x.through + "T12:00:00Z"),
                )}
              </option>
            ))}
          </select>
        </label>
      </div>
      <dl className="md-invoice-numbers" aria-live="polite">
        <div>
          <dt>{t("pricingQuantity")}</dt>
          <dd data-testid="invoice-count">{v.quantity}</dd>
        </div>
        <div>
          <dt>{t("pricingAmount")}</dt>
          <dd data-testid="invoice-estimate">
            <bdi>{money(v.feeCents)}</bdi>
          </dd>
        </div>
        <div>
          <dt>{t("pricingNext")}</dt>
          <dd data-testid="invoice-next">
            <bdi>{price(v.nextCents)}</bdi>
          </dd>
        </div>
      </dl>
      <p>{t("pricingRule")}</p>
      <details data-testid="invoice-rates">
        <summary>
          <ChevronDown size={18} aria-hidden />
          {t("pricingDetails")}
        </summary>
        <table>
          <caption className="sr-only">
            {t("pricingWeek")} · {date(week.from)} – {date(week.through)}
          </caption>
          <thead>
            <tr>
              <th scope="col">{t("pricingRange")}</th>
              <th scope="col">{t("pricingRate")}</th>
              <th scope="col">{t("pricingUnits")}</th>
              <th scope="col">{t("pricingSubtotal")}</th>
            </tr>
          </thead>
          <tbody>
            {v.rows.map((r) => (
              <tr data-active={!!r.count} key={r.from}>
                <th scope="row">
                  <bdi dir="ltr">{r.through ? r.from + "–" + r.through : r.from + "+"}</bdi>
                </th>
                <td>
                  <bdi>{price(r.rateCents)}</bdi>
                </td>
                <td>{r.count}</td>
                <td>
                  <bdi>{money(r.amountCents)}</bdi>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="md-muted">{t("pricingCalendar")}</p>
        <div className="md-invoice-try">
          <label>
            {t("pricingSample")}
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="125"
              className="md-field"
              value={sample}
              data-testid="invoice-try"
              onChange={(event) => change(event.target.value)}
              aria-invalid={!!sample && !example}
            />
          </label>
          <div role="status">
            {example ? (
              <>
                <small>{t("pricingTrial")}</small>
                <strong data-testid="invoice-example">
                  <bdi>{money(example.feeCents)}</bdi>
                </strong>
              </>
            ) : sample ? (
              <span>{t("pricingInvalid")}</span>
            ) : null}
          </div>
        </div>
      </details>
      {week.quantity > 0 && <InvoiceChecks key={week.from} week={week} showOrder={showOrder} />}
      <p className="md-muted">{t("pricingExcluded")}</p>
    </section>
  );
}
function InvoiceChecks({
  week,
  showOrder,
}: {
  week: InvoiceReviewWeek;
  showOrder: (id: string) => void;
}) {
  const { t, money } = useMerchant();
  const [query, change] = useState("");
  const [paidOnly, filter] = useState(false);
  const [size, setSize] = useState(6);
  const csv = useMemo(() => invoicePreviewCsv(week), [week]);
  const term = query.trim().toLowerCase();
  const rows = week.originals.filter(
    (x) => (!paidOnly || x.rateCents > 0) && (!term || x.id.toLowerCase().includes(term)),
  );
  const exportWeek = () => {
    if (!csv || term || paidOnly) return;
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "BORVAT-TEST-" + week.from + ".csv";
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return (
    <details data-testid="invoice-checks">
      <summary>
        <ChevronDown size={18} aria-hidden />
        {t("pricingVerify")}
      </summary>
      <p className="md-muted">{t("pricingOrder")}</p>
      <div className="md-spread">
        <input
          type="search"
          autoComplete="off"
          className="md-field"
          data-testid="invoice-check-filter"
          aria-label={t("pricingFind")}
          placeholder={t("pricingFind")}
          value={query}
          onChange={(event) => {
            change(event.target.value);
            setSize(6);
          }}
        />
        {csv && !term && !paidOnly && (
          <button
            type="button"
            className="md-outline"
            onClick={exportWeek}
            data-testid="invoice-check-csv"
          >
            <Download size={16} aria-hidden />
            {t("pricingCsv")}
          </button>
        )}
      </div>
      {week.feeCents > 0 && (
        <label className="md-price-paid">
          <input
            type="checkbox"
            checked={paidOnly}
            data-testid="invoice-check-priced"
            onChange={(event) => {
              filter(event.target.checked);
              setSize(6);
            }}
          />
          {t("pricingPaid")}
        </label>
      )}
      {!rows.length ? (
        <p className="md-muted" role="status">
          {t("emptyRoute")}
        </p>
      ) : (
        <div className="md-pricing-register">
          {rows.slice(0, size).map((item) => (
            <button
              type="button"
              key={item.id}
              data-testid="invoice-check-original"
              onClick={() => showOrder(item.order)}
            >
              <bdi dir="ltr">#{item.position}</bdi>
              <bdi dir="ltr">{item.id}</bdi>
              <strong>
                <bdi>{item.rateCents ? money(item.rateCents) : t("pricingFree")}</bdi>
              </strong>
              <ChevronRight size={16} aria-hidden />
            </button>
          ))}
        </div>
      )}
      {rows.length > size && (
        <button
          type="button"
          data-testid="invoice-check-more"
          className="md-link"
          onClick={() => setSize(size + 20)}
        >
          {t("more")} ·{" "}
          <bdi dir="ltr">
            {size} / {rows.length}
          </bdi>
        </button>
      )}
    </details>
  );
}
