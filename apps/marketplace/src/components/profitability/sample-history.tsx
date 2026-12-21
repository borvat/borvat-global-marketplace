import { useState } from "react";
import { demoInvoices, type DemoInvoice } from "@/demo/ops";
import { useFinance } from "./finance-labels";
const field =
  "mt-1 block min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 text-base font-normal text-slate-900";
const options = ["all", "payout", "commission", "advertising", "correction"] as const;
type Kind = DemoInvoice["type"] | "all";
export default function SampleHistory() {
  const { t, price, locale } = useFinance();
  const [query, find] = useState("");
  const [type, choose] = useState<Kind>("all");
  const format = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Europe/Amsterdam",
  });
  const date = (day: string) => new Date(day + "T12:00:00Z");
  const q = query.trim().toLocaleLowerCase(locale);
  const items = demoInvoices
    .filter((s) => type === "all" || s.type === type)
    .map((s) => ({
      ...s,
      range: format.formatRange(date(s.periodStart), date(s.periodEnd)),
      when: format.format(date(s.issuedAt)),
    }))
    .filter(
      (s) =>
        !q ||
        [s.range, t(s.type), s.when, s.issuedAt, s.periodStart, s.periodEnd].some((text) =>
          text.toLocaleLowerCase(locale).includes(q),
        ),
    );
  return (
    <section aria-labelledby="sample-title" className="space-y-4">
      <h2 id="sample-title" className="text-xl font-bold">
        {t("samples")}
      </h2>
      <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        {t("sampleInfo")}
      </p>
      <div className="grid gap-3 text-sm font-bold sm:grid-cols-2">
        <label>
          {t("sampleSearch")}
          <input
            type="search"
            autoComplete="off"
            className={field}
            value={query}
            onChange={(e) => find(e.target.value)}
          />
        </label>
        <label>
          {t("type")}
          <select className={field} value={type} onChange={(e) => choose(e.target.value as Kind)}>
            {options.map((key) => (
              <option key={key} value={key}>
                {t(key)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {items.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((row) => (
            <li
              key={row.id}
              className="space-y-2 rounded-xl border bg-white p-4 text-sm text-slate-800"
            >
              <div className="flex flex-wrap justify-between gap-2 text-base font-bold">
                <h3>{t(row.type)}</h3>
                <bdi>{price(row.amountCents)}</bdi>
              </div>
              <p>
                {t("period")} · <bdi>{row.range}</bdi>
              </p>
              <p>
                {t("issued")} · <time dateTime={row.issuedAt}>{row.when}</time> · {t(row.status)}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p role="status">{t("noSample")}</p>
      )}
    </section>
  );
}
