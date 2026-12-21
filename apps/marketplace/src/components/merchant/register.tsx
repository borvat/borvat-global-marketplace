import { when, digits } from "./display";
import { useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, ScanBarcode } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  registerRows,
  matchRegister,
  type StockFilter,
  type RegisterFilter as Filter,
  type Warehouse,
  type RegisterItem,
} from "@/lib/catalog/warehouse-register";
import { verifiedStockCsv } from "@/lib/catalog/warehouse-export";
import { destinations, readFacts, type Destination } from "@/lib/catalog/store-facts";
import {
  Workspace,
  type Choice,
  Message,
  Pager,
  action,
  field,
  pageSize,
  panel,
  primary,
} from "./frame";
import { StockSummary, WarehouseRead } from "./overview";
import { ProductRow } from "./stock-item";

const filters: Record<StockFilter, string> = {
  all: "Alle aantallen",
  empty: "Geen vrije voorraad",
  low: "Nog 1–5 vrij",
  unknown: "Zonder saldo",
  attention: "Controle nodig",
};
const countries: Record<Destination, string> = {
  NL: "Nederland",
  BE: "België",
  DE: "Duitsland",
  FR: "Frankrijk",
};
function ExportStock({
  choice,
  filter,
  selection,
}: {
  choice: Choice;
  filter: Filter;
  selection: RegisterItem[];
}) {
  const [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  const current = useRef(false),
    lock = useRef(false);
  useLayoutEffect(() => {
    current.current = true;
    return () => {
      current.current = false;
    };
  }, []);
  async function save() {
    if (!current.current || lock.current || !selection.length) return;
    lock.current = true;
    setMsg("Saldo en toegang controleren…");
    setBusy(true);
    try {
      const data = await verifiedStockCsv(supabase, choice.scope, choice.member, filter, selection);
      if (!current.current) return;
      const link = document.createElement("a");
      const url = URL.createObjectURL(new Blob([data], { type: "text/csv;charset=utf-8" }));
      try {
        link.href = url;
        link.download = `BORVAT-voorraad-${choice.scope.company}-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.append(link);
        link.click();
        setMsg("Het CSV-bestand is aan je browser doorgegeven.");
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
    } catch (error) {
      if (current.current)
        setMsg(
          error instanceof Error && error.message === "export_size"
            ? "Dit rapport is te groot. Kies een kleiner deel van de voorraad."
            : "Download gestopt. Vernieuw de voorraad en controleer je toegang.",
        );
    } finally {
      lock.current = false;
      if (current.current) setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="max-w-2xl text-sm text-slate-600">
        Alleen de gefilterde SKU’s van dit bedrijf, over alle pagina’s. Lege aantallen zijn
        onbekend. SKU en GTIN krijgen een tekstmarkering voor spreadsheets.
        <p role="status" className="font-bold text-slate-900">
          {msg}
        </p>
      </div>
      <button type="button" className={primary} onClick={save} disabled={!selection.length || busy}>
        <Download size={18} aria-hidden />
        CSV downloaden ({digits.format(selection.length)})
      </button>
    </div>
  );
}

// Only the query and identifiers survive refresh. A scan is resolved again
// against the new, authorised set before any result is displayed or saved.
function useSelection(initial: StockFilter) {
  const [filter, apply] = useState<Filter>({ q: "", stock: initial });
  const [market, switchMarket] = useState<Destination>("NL");
  const [requested, go] = useState(0);
  return { filter, apply, market, switchMarket, requested, go };
}
type Preferences = ReturnType<typeof useSelection>;
function Report({
  report,
  choice,
  inventory,
  prefs,
}: {
  report: Warehouse;
  choice: Choice;
  inventory: boolean;
  prefs: Preferences;
}) {
  const { filter: chosen, apply, market, switchMarket, requested, go } = prefs;
  const hasStock = report.totals !== null;
  const filter: Filter = hasStock ? chosen : { ...chosen, stock: "all" };
  const [issue, warn] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const selection = registerRows(report.items, filter);
  const scan = filter.exact ? selection[0] : null;
  const page = Math.min(requested, Math.max(0, Math.ceil(selection.length / pageSize) - 1));
  const start = page * pageSize,
    visible = selection.slice(start, start + pageSize);
  const rows = visible.map(({ sku, product }) => ({ sku, product }));
  const store = !inventory && choice.scope.store && rows.length > 0;
  const query = useQuery({
    queryKey: ["merchant", "evidence", choice.scope, market, rows],
    enabled: !!store,
    queryFn: () => readFacts(supabase, choice.scope, market, rows),
    gcTime: 0,
    retry: false,
  });
  const result = store && !query.isFetching && !query.isError ? query.data : null;
  function change(newFilter: Filter) {
    warn("");
    go(0);
    apply({ q: newFilter.q, stock: newFilter.stock });
  }
  function lookup() {
    const match = matchRegister(report.items, filter.q);
    if (!match) {
      warn("Geen unieke SKU of GTIN gevonden. Controleer de code of zoek op naam.");
      return;
    }
    go(0);
    warn("");
    apply({ q: filter.q, stock: "all", exact: match.sku });
    input.current?.select();
  }
  if (inventory && !hasStock)
    return (
      <Message>
        Dit account heeft geen toegang tot voorraadsaldi. Vraag de beheerder van je bedrijf om
        toegang.
      </Message>
    );
  if (!report.items.length)
    return <Message>Dit bedrijf heeft nog geen SKU’s in de catalogus.</Message>;
  return (
    <>
      {inventory && report.totals ? (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-3 text-brand font-bold underline underline-offset-4">
            Bedrijfstotaal · {digits.format(report.totals.free)} vrij in alle magazijnen
          </summary>
          <StockSummary report={report} company={choice.member.company_name} />
        </details>
      ) : (
        <p className="text-sm text-slate-700">
          Producten en SKU’s horen bij je bedrijf. Prijs en btw-indeling gelden voor het gekozen
          land. Een actief artikel is geen bewijs van publicatie.
        </p>
      )}
      <section className={panel + " space-y-3"} aria-label="Selectie">
        <div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_minmax(12rem,auto)] xl:grid-cols-[minmax(17rem,1fr)_auto_auto_auto]">
          <form
            className="flex min-w-0 items-end gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              lookup();
            }}
          >
            <label className="block min-w-0 flex-1 text-sm font-bold">
              Zoeken of scannen
              <input
                ref={input}
                type="search"
                maxLength={200}
                autoComplete="off"
                placeholder={
                  inventory ? "SKU, GTIN, product of locatie" : "SKU, GTIN, product of merk"
                }
                value={filter.q}
                className={field}
                onChange={(e) => change({ ...filter, q: e.currentTarget.value })}
              />
            </label>
            <button
              type="submit"
              className={action + " min-h-12"}
              aria-label="Exacte SKU of GTIN zoeken"
              title="Exacte SKU of GTIN zoeken"
              disabled={!filter.q.trim()}
            >
              <ScanBarcode size={21} aria-hidden />
            </button>
          </form>
          {hasStock && (
            <label className="min-w-0 text-sm font-bold">
              Voorraadfilter
              <select
                className={field}
                value={filter.stock}
                onChange={(e) => change({ ...filter, stock: e.currentTarget.value as StockFilter })}
              >
                {Object.entries(filters).map(([v, text]) => (
                  <option key={v} value={v}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!inventory && choice.scope.store && (
            <label className="min-w-0 text-sm font-bold">
              Bestemmingsland
              <select
                className={field}
                value={market}
                onChange={(e) => switchMarket(e.currentTarget.value as Destination)}
              >
                {destinations.map((v) => (
                  <option key={v} value={v}>
                    {countries[v]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className={action + " min-h-12"}
            onClick={() => {
              change({ q: "", stock: "all" });
              input.current?.focus();
            }}
          >
            Filters wissen
          </button>
        </div>
        <p className="text-sm text-slate-600">
          Typ om te filteren. Druk op Enter voor een exacte code in het hele bedrijf.
        </p>
        {issue && (
          <p role="alert" className="text-sm font-bold text-amber-900">
            {issue}
          </p>
        )}
        {filter.exact && !scan && (
          <p role="alert" className="text-sm font-bold text-amber-900">
            Deze code is veranderd. Controleer het artikel en scan opnieuw.
          </p>
        )}
        {scan && (
          <p role="status" className="text-sm font-bold text-emerald-900">
            Exact gevonden ∙ {scan.code} · <bdi>{scan.title ?? "Product ontbreekt"}</bdi>
            {scan.stock && <> · {digits.format(scan.stock.free)} vrij</>}
          </p>
        )}
        {inventory && (
          <ExportStock
            key={JSON.stringify([filter, scan?.sku])}
            choice={choice}
            filter={filter}
            selection={selection}
          />
        )}
      </section>
      {!inventory && !choice.scope.store && (
        <Message>Koppel een winkel om landprijzen en publicaties te bekijken.</Message>
      )}
      {store ? (
        query.isFetching ? (
          <p role="status">Winkelgegevens controleren…</p>
        ) : result ? (
          <p className="text-sm text-slate-600">
            Winkelgegevens van {when(result.observed)} (Amsterdam). De verzendinstelling toont geen
            bezorgdatum of bezorgkosten.
          </p>
        ) : (
          <Message refresh={() => void query.refetch()}>
            Winkelgegevens zijn niet beschikbaar. Prijzen, btw, publicatie en verzending blijven
            leeg.
          </Message>
        )
      ) : null}
      <section className="space-y-3" aria-label="Artikelen">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold">{inventory ? "Per SKU" : "Bedrijfscatalogus"}</h2>
          <Pager page={page} total={selection.length} setPage={go} />
        </div>
        {visible.length ? (
          <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white shadow-sm">
            {visible.map((row, i) => (
              <ProductRow
                key={row.sku}
                item={row}
                inventory={inventory}
                hasStock={hasStock}
                evidence={result?.items[i]}
                market={market}
              />
            ))}
          </div>
        ) : (
          <Message>
            Geen artikelen voor deze selectie. Probeer een andere code of wis de filters.
          </Message>
        )}
      </section>
    </>
  );
}

function LiveReport({
  choice,
  inventory,
  initial,
}: {
  choice: Choice;
  inventory: boolean;
  initial: StockFilter;
}) {
  const prefs = useSelection(initial);
  return (
    <WarehouseRead choice={choice}>
      {(report) => <Report report={report} choice={choice} inventory={inventory} prefs={prefs} />}
    </WarehouseRead>
  );
}
export function Register({
  inventory = false,
  initial = "all",
}: {
  inventory?: boolean;
  initial?: StockFilter;
}) {
  return (
    <Workspace
      title={inventory ? "Voorraad" : "Catalogus"}
      page={inventory ? "inventory" : "catalog"}
    >
      {(choice) => (
        <LiveReport key={initial} choice={choice} inventory={inventory} initial={initial} />
      )}
    </Workspace>
  );
}
