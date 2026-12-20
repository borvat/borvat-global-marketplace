import { useEffect, useMemo, useState } from "react";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import {
  summarizeProfitability,
  REQUIRED_COST_CATEGORIES,
  type ProfitabilityLedgerEntry,
  type ProfitabilitySummary,
} from "@/lib/profitability/domain";
import { fetchOwnProfitabilityEntries } from "@/lib/profitability/repository";

import { useFinance } from "./finance-labels";
const action =
  "min-h-10 rounded-xl border border-border bg-white px-3 text-sm font-semibold text-brand hover:bg-muted aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white";
export function ProfitabilityDashboard() {
  const { t } = useFinance();
  const actor = useVerifiedBuyer();
  if (actor.phase !== "ready")
    return <p role="status">{actor.phase === "loading" ? t("pending") : t("fail")}</p>;
  return <PeriodView key={actor.id} owner={actor.id} />;
}

function PeriodView({ owner }: { owner: string }) {
  const { t, lang } = useFinance();
  const [days, choose] = useState(90);
  const [revision, retry] = useState(0);
  return (
    <section aria-label={t("actual")} lang={lang} className="min-w-0 space-y-4 text-sm">
      <header className="space-y-2">
        <h2 className="text-xl font-bold">{t("actual")}</h2>
        <p className="max-w-3xl text-muted-foreground">{t("intro")}</p>
      </header>
      <div role="group" aria-label={t("period")} className="flex flex-wrap gap-2">
        {[30, 90, 365].map((d) => (
          <button
            type="button"
            className={action}
            key={d}
            aria-pressed={days === d}
            onClick={() => choose(d)}
          >
            {d} {t("days")}
          </button>
        ))}
        <button
          className={action + " sm:ms-auto"}
          type="button"
          onClick={() => retry((n) => n + 1)}
        >
          {t("refresh")}
        </button>
      </div>
      <Ledger key={days + "-" + revision} owner={owner} days={days} />
    </section>
  );
}
type State =
  | { state: "loading" | "unavailable" }
  | { state: "ready"; entries: ProfitabilityLedgerEntry[]; from: Date; to: Date };
function Ledger({ owner, days }: { owner: string; days: number }) {
  const { t, locale } = useFinance();
  const [result, set] = useState<State>({ state: "loading" });
  useEffect(() => {
    let active = true;
    const to = new Date();
    const from = new Date(to.getTime() - days * 86400000);
    void fetchOwnProfitabilityEntries(
      { fromIso: from.toISOString(), toIso: to.toISOString() },
      owner,
    ).then((res) => {
      if (active) set(res.state === "ready" ? { ...res, from, to } : { state: "unavailable" });
    });
    return () => {
      active = false;
    };
  }, [owner, days]);
  if (result.state === "loading") return <p role="status">{t("reading")}</p>;
  if (result.state !== "ready")
    return (
      <p role="alert" className="rounded-xl border bg-muted p-4">
        {t("unavailable")}
      </p>
    );
  if (!result.entries.length) return <p role="status">{t("empty")}</p>;
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  return (
    <>
      <p className="text-muted-foreground">
        <bdi>
          {time.format(result.from)} – {time.format(result.to)} (UTC)
        </bdi>
        . {t("bounds")}
      </p>
      <Report entries={result.entries} />
    </>
  );
}

function Report({ entries }: { entries: ProfitabilityLedgerEntry[] }) {
  const { t } = useFinance();
  const shops = useMemo(
    () => [...new Set(entries.map((e) => e.commerceSellerId))].sort(),
    [entries],
  );
  const [store, setStore] = useState(shops[0]);
  const [groupBy, group] = useState<"product" | "reel">("product");
  const [missing, filter] = useState(false);
  const [page, go] = useState(0);
  const summaries = useMemo(() => {
    try {
      return summarizeProfitability(
        entries.filter((e) => e.commerceSellerId === store),
        groupBy,
      );
    } catch {
      return null;
    }
  }, [entries, store, groupBy]);
  const pending = summaries?.filter((s) => !s.complete) ?? [];
  const rows = (missing ? pending : summaries) ?? [];
  const size = 12;
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-col gap-1 font-semibold">
          {t("shop")}
          <select
            data-testid="ledger-shop"
            className="min-h-10 max-w-full rounded-xl border border-slate-400 px-3"
            value={store}
            onChange={(e) => {
              setStore(e.target.value);
              filter(false);
              go(0);
            }}
          >
            {shops.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        <div role="group" aria-label={t("group")} className="flex flex-wrap gap-2">
          <button
            className={action}
            aria-pressed={groupBy === "product"}
            onClick={() => {
              group("product");
              go(0);
            }}
          >
            {t("item")}
          </button>
          <button
            className={action}
            aria-pressed={groupBy === "reel"}
            onClick={() => {
              group("reel");
              go(0);
            }}
          >
            {t("clip")}
          </button>
        </div>
        <label className="flex min-h-10 items-center gap-2">
          <input
            type="checkbox"
            className="size-4"
            checked={missing}
            onChange={(e) => {
              filter(e.target.checked);
              go(0);
            }}
          />
          {t("onlyMissing")} ({pending.length})
        </label>
      </div>
      {!summaries ? (
        <p role="alert">{t("conflict")}</p>
      ) : !rows.length ? (
        <p role="status">{t("found")}</p>
      ) : (
        <div className="space-y-4" data-testid="ledger-result">
          <p role="status" className="text-muted-foreground">
            {t("shop")} <bdi>{store}</bdi> · {t("results")} {rows.length}
          </p>
          {rows.slice(page * size, (page + 1) * size).map((s) => (
            <Statement key={s.key} summary={s} byReel={groupBy === "reel"} />
          ))}
          {rows.length > size && (
            <nav aria-label={t("actual")} className="flex items-center justify-between gap-2">
              <button className={action} disabled={page === 0} onClick={() => go(page - 1)}>
                {t("previous")}
              </button>
              <bdi dir="ltr">
                {page + 1} / {Math.ceil(rows.length / size)}
              </bdi>
              <button
                className={action}
                disabled={(page + 1) * size >= rows.length}
                onClick={() => go(page + 1)}
              >
                {t("next")}
              </button>
            </nav>
          )}
        </div>
      )}
    </>
  );
}
function Statement({ summary: s, byReel }: { summary: ProfitabilitySummary; byReel: boolean }) {
  const { t, locale, price: money } = useFinance();
  const price = (value: number | null) => <bdi>{money(value, s.currency)}</bdi>;
  return (
    <article className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 [overflow-wrap:anywhere] sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-muted-foreground">
            <bdi dir="ltr">
              {s.period} · {s.currency}
            </bdi>
          </p>
          <h3 className="text-base font-bold">
            <bdi>{s.productId}</bdi>
          </h3>
          {byReel && (
            <p>
              {t("video")} · <bdi>{s.reelId ?? t("none")}</bdi>
            </p>
          )}
        </div>
        <span
          className={
            s.complete
              ? "rounded-lg bg-emerald-50 px-3 py-1 font-semibold text-emerald-900"
              : "rounded-lg bg-amber-50 px-3 py-1 font-semibold text-amber-950"
          }
        >
          {s.complete ? t("done") : t("missing")}
        </span>
      </header>
      <dl className="grid gap-3 rounded-xl bg-muted p-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt>{t("revenue")}</dt>
          <dd className="font-bold tabular-nums">{price(s.revenueCents)}</dd>
        </div>
        <div>
          <dt>{t("basis")}</dt>
          <dd className="font-bold tabular-nums" data-testid="ledger-net-sales">
            {price(s.netRevenueCents)}
          </dd>
        </div>
        <div>
          <dt>{t("profit")}</dt>
          <dd className="font-bold tabular-nums" data-testid="ledger-profit">
            {price(s.netProfitCents)}
          </dd>
        </div>
        <div>
          <dt>{t("formula")}</dt>
          <dd className="font-bold tabular-nums">
            {s.marginRatio === null
              ? s.complete
                ? t("na")
                : t("uncertain")
              : new Intl.NumberFormat(locale, {
                  style: "percent",
                  maximumFractionDigits: 1,
                }).format(s.marginRatio)}
          </dd>
        </div>
      </dl>
      <p>
        {t("matched")}{" "}
        <bdi dir="ltr">
          {s.fullyMatchedOrderCount} / {s.orderCount}
        </bdi>{" "}
        · {s.vatTreatments.map((item) => t(item)).join(" · ")}
      </p>
      {!s.complete && (
        <div className="space-y-1 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
          <p>
            <strong>{t("check")}</strong>
          </p>
          <p>{s.missingCategories.map((c) => t(c)).join(" · ")}</p>
          {s.unassignedCount > 0 && (
            <p>
              {t("unmatched")} · {s.unassignedCount}
            </p>
          )}
          <p>{t("zero")}</p>
        </div>
      )}
      <details>
        <summary className="cursor-pointer rounded-md py-2 font-semibold text-brand underline underline-offset-2">
          {t("details")}
        </summary>
        <dl className="divide-y divide-border">
          {REQUIRED_COST_CATEGORIES.map((c) => (
            <div key={c} className="flex flex-wrap justify-between gap-x-3 py-2">
              <dt>
                {t(c)}
                {s.unmatchedOrderIds[c].length > 0 && (
                  <span className="block text-xs text-muted-foreground">
                    {t("inspect")} · {s.unmatchedOrderIds[c].length}
                  </span>
                )}
              </dt>
              <dd className="font-medium tabular-nums">{price(s.costsCents[c])}</dd>
            </div>
          ))}
        </dl>
      </details>
    </article>
  );
}
