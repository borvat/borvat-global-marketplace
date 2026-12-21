import { useRef, useState } from "react";
import { Plus, Trash2, RotateCcw, ChevronDown } from "lucide-react";
import {
  compareIssuance,
  type ExampleOutlet,
} from "../../../../../packages/markets/invoice-comparison.mjs";
import { useFinance } from "./finance-labels";

type Row = Omit<ExampleOutlet, "originals"> & { value: string };
const original: Row[] = [
  { store: 1, company: 1, authority: "delegated", value: "8" },
  { store: 2, company: 1, authority: "delegated", value: "7" },
  { store: 3, company: 2, authority: "delegated", value: "11" },
];
const field =
  "mt-1 block min-h-11 w-full rounded-xl border border-slate-400 bg-white px-2.5 py-1 text-base font-normal text-slate-950";
const button =
  "inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-brand hover:bg-accent disabled:opacity-60";
function units(value: string) {
  const label = value
    .trim()
    .replace(/[٠-٩]/gu, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/gu, (d) => String(d.charCodeAt(0) - 1776));
  return /^\d{1,7}$/.test(label) && Number(label) <= 1_000_000 ? Number(label) : NaN;
}
function estimate(rows: Row[]) {
  try {
    return compareIssuance(
      rows.map(({ value, ...item }) => ({ ...item, originals: units(value) })),
    );
  } catch {
    return null;
  }
}
export default function InvoiceStudy() {
  const { t, price } = useFinance();
  const [rows, update] = useState(original);
  const next = useRef(original.length + 1);
  const add = useRef<HTMLButtonElement>(null);
  const estimateFor = estimate(rows);
  const modify = (index: number, patch: Partial<Pick<Row, "authority" | "value" | "company">>) =>
    update(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const names = Array.from(
    { length: Math.max(3, rows.length, ...rows.map((row) => row.company)) },
    (_, i) => i + 1,
  );
  function clear() {
    update(original);
    next.current = original.length + 1;
  }
  return (
    <section aria-labelledby="invoice-title" className="space-y-5">
      <header className="space-y-2 rounded-2xl bg-brand p-4 text-white sm:p-6">
        <span className="inline-block rounded-full bg-accent-yellow px-2.5 py-1 text-xs font-bold text-slate-900">
          {t("simulation")}
        </span>
        <h2 className="text-2xl font-bold" id="invoice-title">
          {t("perCompany")}
        </h2>
        <p className="max-w-3xl text-sm leading-6">{t("byWeek")}</p>
        <p className="max-w-3xl text-sm leading-6">{t("skip")}</p>
      </header>
      <p className="text-sm text-slate-700">{t("noCharge")}</p>
      <div className="grid items-start gap-5 lg:grid-cols-[1.25fr_1fr]">
        <div className="space-y-3">
          {rows.map(({ store, company, authority, value }, i) => (
            <fieldset
              key={store}
              className="min-w-0 rounded-2xl border border-slate-200 bg-white px-4 pb-4 shadow-sm"
              data-testid={"invoice-store-" + store}
            >
              <legend className="px-1 text-sm font-bold text-brand">
                {t("shop")} {store}
              </legend>
              <div className="mt-2 grid min-w-0 grid-cols-1 items-end gap-3 text-sm font-semibold min-[440px]:grid-cols-2 md:grid-cols-[1fr_1.2fr_.95fr_auto] lg:grid-cols-2 xl:grid-cols-[1fr_1.2fr_.95fr_auto]">
                <label className="min-w-0">
                  {t("company")}
                  <select
                    className={field}
                    data-testid={"invoice-company-" + store}
                    value={company}
                    onChange={(e) => modify(i, { company: Number(e.target.value) })}
                  >
                    {names.map((id) => (
                      <option key={id} value={id}>
                        {t("company")} {id}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="min-w-0">
                  {t("source")}
                  <select
                    className={field}
                    data-testid={"invoice-source-" + store}
                    value={authority}
                    onChange={(e) =>
                      modify(i, { authority: e.target.value === "own" ? "own" : "delegated" })
                    }
                  >
                    {(["delegated", "own"] as const).map((a) => (
                      <option key={a} value={a}>
                        {t(a)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="min-w-0">
                  {t("originals")}
                  <input
                    id={"volume-" + store}
                    dir="ltr"
                    className={field + " tabular-nums"}
                    data-testid={"invoice-count-" + store}
                    autoComplete="off"
                    type="text"
                    inputMode="numeric"
                    value={value}
                    aria-invalid={!Number.isFinite(units(value))}
                    aria-describedby={estimateFor ? undefined : "invoice-invalid"}
                    onChange={(e) => modify(i, { value: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  className={button + " justify-center self-end"}
                  disabled={rows.length === 1}
                  aria-label={t("remove") + " · " + t("shop") + " " + store}
                  onClick={() => {
                    update(rows.filter((r) => r.store !== store));
                    requestAnimationFrame(() => add.current?.focus());
                  }}
                >
                  <Trash2 size={17} aria-hidden />
                  <span className="md:sr-only lg:not-sr-only xl:sr-only">{t("remove")}</span>
                </button>
              </div>
            </fieldset>
          ))}
          <div className="flex flex-wrap gap-2">
            <button
              ref={add}
              type="button"
              className={button}
              disabled={rows.length === 24}
              onClick={() => {
                const id = next.current++;
                update([
                  ...rows,
                  { store: id, authority: "delegated", company: rows.at(-1)!.company, value: "0" },
                ]);
                requestAnimationFrame(() => document.getElementById("volume-" + id)?.focus());
              }}
            >
              <Plus size={16} aria-hidden />
              {t("added")}
            </button>
            <button type="button" className={button} onClick={clear}>
              <RotateCcw size={16} aria-hidden />
              {t("reset")}
            </button>
          </div>
        </div>
        <div className="space-y-3">
          {estimateFor ? (
            <div className="space-y-3">
              {estimateFor.map((g) => (
                <article
                  className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  key={g.company}
                  data-testid={"invoice-total-" + g.company}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xl font-bold">
                      {t("company")} {g.company}
                    </h3>
                    <span className="inline-flex rounded-lg bg-blue-50 px-2 py-1 text-sm font-bold text-brand">
                      {t("week")} ·&nbsp;
                      <bdi data-testid={"invoice-fee-" + g.company}>{price(g.feeCents)}</bdi>
                    </span>
                  </div>
                  <dl className="space-y-2 text-sm">
                    {(
                      [
                        ["counted", g.quantity],
                        ["excluded", g.excluded],
                        ["nextInvoice", price(g.nextCents)],
                      ] as const
                    ).map(([k, v]) => (
                      <div key={k} className="flex flex-wrap justify-between gap-2">
                        <dt>{t(k)}</dt>
                        <dd className="font-bold tabular-nums">
                          <bdi>{v}</bdi>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <details>
                    <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 border-t border-slate-200 text-sm font-bold text-brand">
                      {t("tiers")}
                      <ChevronDown aria-hidden size={16} />
                    </summary>
                    <dl className="space-y-1.5 text-sm">
                      {g.rows.map((r) => (
                        <div
                          className={
                            "flex flex-wrap items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 " +
                            (r.count ? "bg-blue-50 text-brand" : "bg-slate-50 text-slate-700")
                          }
                          key={r.from}
                        >
                          <dt>
                            <bdi dir="ltr">
                              {r.through ? r.from + "–" + r.through : r.from + "+"}
                            </bdi>
                          </dt>
                          <dd dir="ltr" className="tabular-nums">
                            {r.count} × <bdi>{price(r.rateCents)}</bdi> ={" "}
                            <strong>
                              <bdi>{price(r.amountCents)}</bdi>
                            </strong>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                </article>
              ))}
            </div>
          ) : (
            <p
              id="invoice-invalid"
              className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm font-bold text-red-950"
              role="alert"
            >
              {t("incorrect")}
            </p>
          )}
          <p className="text-sm font-medium leading-6 text-slate-700">{t("noTax")}</p>
        </div>
      </div>
    </section>
  );
}
