import { useEffect, useMemo, useState } from "react";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import {
  summarizeProfitability,
  REQUIRED_COST_CATEGORIES,
  type CostCategory,
  type ProfitabilityLedgerEntry,
  type ProfitabilitySummary,
} from "@/lib/profitability/domain";
import { fetchOwnProfitabilityEntries } from "@/lib/profitability/repository";

const categories: Record<CostCategory | "revenue" | "vat_treatment", string> = {
  revenue: "Omzet",
  cogs: "Inkoop",
  commission: "Commissie",
  shipping: "Verzending",
  returns_refunds: "Retouren en terugbetalingen",
  ad_spend: "Advertenties",
  vat: "Btw",
  vat_treatment: "Btw-behandeling",
};
const tax = {
  included_in_revenue: "Omzet inclusief btw",
  excluded_from_revenue: "Omzet exclusief btw",
  reverse_charge: "Btw verlegd",
  exempt: "Vrijgesteld",
  unknown: "Btw-behandeling onbekend",
};
const incomplete = "Nog niet bevestigd";
const action =
  "min-h-10 rounded-xl border border-border bg-white px-3 text-sm font-semibold text-brand hover:bg-muted aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white";
const money = (value: number | null, currency: string) =>
  value === null
    ? incomplete
    : new Intl.NumberFormat("nl-NL", {
        style: "currency",
        currency,
        currencyDisplay: "code",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(value / 100);

export function ProfitabilityDashboard() {
  const actor = useVerifiedBuyer();
  if (actor.phase !== "ready")
    return (
      <p role="status">
        {actor.phase === "loading"
          ? "Account controleren…"
          : "Je account kon niet worden gecontroleerd."}
      </p>
    );
  return <PeriodView key={actor.id} owner={actor.id} />;
}

function PeriodView({ owner }: { owner: string }) {
  const [days, choose] = useState(90);
  const [revision, retry] = useState(0);
  return (
    <section aria-label="Winst per winkel" lang="nl" className="min-w-0 space-y-4 text-sm">
      <header className="space-y-2">
        <h2 className="text-xl font-bold">Winst per winkel</h2>
        <p className="max-w-3xl text-muted-foreground">
          Alleen geregistreerde boekingen van je gekoppelde winkels. Deze bedragen zijn geen
          uitbetaling. Kosten en omzet worden per bestelling en aanbod gecontroleerd.
        </p>
      </header>
      <div role="group" aria-label="Periode" className="flex flex-wrap gap-2">
        {[30, 90, 365].map((d) => (
          <button
            type="button"
            className={action}
            key={d}
            aria-pressed={days === d}
            onClick={() => choose(d)}
          >
            {d} dagen
          </button>
        ))}
        <button
          className={action + " sm:ms-auto"}
          type="button"
          onClick={() => retry((n) => n + 1)}
        >
          Vernieuwen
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
  if (result.state === "loading") return <p role="status">Boekingen controleren…</p>;
  if (result.state !== "ready")
    return (
      <p role="alert" className="rounded-xl border bg-muted p-4">
        Geen volledig overzicht beschikbaar. Controleer je winkelkoppeling en probeer het opnieuw.
      </p>
    );
  if (!result.entries.length)
    return (
      <p role="status">Geen boekingen gevonden. Er is geen winstberekening voor deze periode.</p>
    );
  const time = new Intl.DateTimeFormat("nl-NL", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  return (
    <>
      <p className="text-muted-foreground">
        Van {time.format(result.from)} tot {time.format(result.to)} (UTC). De eerste en laatste
        maand kunnen gedeeltelijk zijn.
      </p>
      <Report entries={result.entries} />
    </>
  );
}

function Report({ entries }: { entries: ProfitabilityLedgerEntry[] }) {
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
          Winkel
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
        <div role="group" aria-label="Groeperen" className="flex flex-wrap gap-2">
          <button
            className={action}
            aria-pressed={groupBy === "product"}
            onClick={() => {
              group("product");
              go(0);
            }}
          >
            Per product
          </button>
          <button
            className={action}
            aria-pressed={groupBy === "reel"}
            onClick={() => {
              group("reel");
              go(0);
            }}
          >
            Per video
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
          Alleen onvolledig ({pending.length})
        </label>
      </div>
      {!summaries ? (
        <p role="alert">De boekingen zijn niet consistent. Er is geen winst berekend.</p>
      ) : !rows.length ? (
        <p role="status">Geen ontbrekende gegevens in deze selectie.</p>
      ) : (
        <div className="space-y-4" data-testid="ledger-result">
          <p role="status" className="text-muted-foreground">
            Winkel <bdi>{store}</bdi> · {rows.length}{" "}
            {rows.length === 1 ? "resultaat" : "resultaten"}
          </p>
          {rows.slice(page * size, (page + 1) * size).map((s) => (
            <Statement key={s.key} summary={s} byReel={groupBy === "reel"} />
          ))}
          {rows.length > size && (
            <nav aria-label="Winstoverzicht" className="flex items-center justify-between gap-2">
              <button className={action} disabled={page === 0} onClick={() => go(page - 1)}>
                Vorige
              </button>
              <span>
                {page + 1} van {Math.ceil(rows.length / size)}
              </span>
              <button
                className={action}
                disabled={(page + 1) * size >= rows.length}
                onClick={() => go(page + 1)}
              >
                Volgende
              </button>
            </nav>
          )}
        </div>
      )}
    </>
  );
}
function Statement({ summary: s, byReel }: { summary: ProfitabilitySummary; byReel: boolean }) {
  const price = (value: number | null) => money(value, s.currency);
  return (
    <article className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 [overflow-wrap:anywhere] sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-muted-foreground">
            {s.period} · {s.currency}
          </p>
          <h3 className="text-base font-bold">
            <bdi>{s.productId}</bdi>
          </h3>
          {byReel && (
            <p>
              Video · <bdi>{s.reelId ?? "Geen video gekoppeld"}</bdi>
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
          {s.complete ? "Volledig" : "Onvolledig"}
        </span>
      </header>
      <dl className="grid gap-3 rounded-xl bg-muted p-3 sm:grid-cols-3">
        <div>
          <dt>Omzet</dt>
          <dd className="font-bold tabular-nums">{price(s.revenueCents)}</dd>
        </div>
        <div>
          <dt>Nettowinst</dt>
          <dd className="font-bold tabular-nums" data-testid="ledger-profit">
            {price(s.netProfitCents)}
          </dd>
        </div>
        <div>
          <dt>Marge</dt>
          <dd className="font-bold tabular-nums">
            {s.marginRatio === null
              ? s.complete
                ? "Niet van toepassing"
                : incomplete
              : new Intl.NumberFormat("nl-NL", {
                  style: "percent",
                  maximumFractionDigits: 1,
                }).format(s.marginRatio)}
          </dd>
        </div>
      </dl>
      <p>
        {s.fullyMatchedOrderCount} van {s.orderCount} bestellingen volledig gekoppeld.{" "}
        {s.vatTreatments.map((t) => tax[t]).join(" · ")}
      </p>
      {!s.complete && (
        <div className="space-y-1 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
          <p>
            <strong>Controleer de volgende gegevens</strong>
          </p>
          <p>{s.missingCategories.map((c) => categories[c]).join(" · ")}</p>
          {s.unassignedCount > 0 && (
            <p>Boekingen zonder bijbehorende omzet in deze periode · {s.unassignedCount}</p>
          )}
          <p>Een ontbrekend bedrag telt pas als nul als dit is bevestigd.</p>
        </div>
      )}
      <details>
        <summary className="cursor-pointer rounded-md py-2 font-semibold text-brand underline underline-offset-2">
          Kosten en ontbrekende koppelingen
        </summary>
        <dl className="divide-y divide-border">
          {REQUIRED_COST_CATEGORIES.map((c) => (
            <div key={c} className="flex flex-wrap justify-between gap-x-3 py-2">
              <dt>
                {categories[c]}
                {s.unmatchedOrderIds[c].length > 0 && (
                  <span className="block text-xs text-muted-foreground">
                    Te controleren bestellingen · {s.unmatchedOrderIds[c].length}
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
