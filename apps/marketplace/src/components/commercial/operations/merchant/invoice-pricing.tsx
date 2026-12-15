import { useState } from "react";
import { ChevronDown, ReceiptText } from "lucide-react";
import { previewInvoiceTiers } from "../../../../../../../packages/markets/invoice-tiers.mjs";
import {
  type InvoiceUsage,
  invoicePreviewScope,
} from "../../../../../../../packages/markets/invoice-usage.mjs";
import { deliveryWeek } from "../../../../../../../packages/markets/settlement.mjs";
import { useMerchant } from "./format";

function readyWeeks(value: InvoiceUsage) {
  if (
    value?.scope !== invoicePreviewScope ||
    value.state !== "ready" ||
    !Array.isArray(value.weeks) ||
    !value.weeks.length
  )
    return null;
  try {
    let previous = "";
    for (const entry of value.weeks) {
      const slot = deliveryWeek(Date.parse(entry.from + "T12:00:00Z"));
      if (
        slot.from !== entry.from ||
        slot.through !== entry.through ||
        (previous && entry.from >= previous) ||
        previewInvoiceTiers(entry.quantity).feeCents !== entry.feeCents
      )
        return null;
      previous = entry.from;
    }
    return value.weeks;
  } catch {
    return null;
  }
}

export function InvoicePricing({ usage }: { usage: InvoiceUsage }) {
  const { t, date, money } = useMerchant();
  const [picked, select] = useState("");
  const [sample, change] = useState("");
  const weeks = readyWeeks(usage);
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
                {date(x.from)} – {date(x.through)}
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
      <p className="md-muted">{t("pricingExcluded")}</p>
    </section>
  );
}
