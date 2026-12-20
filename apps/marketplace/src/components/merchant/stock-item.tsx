import type { RegisterItem } from "@/lib/catalog/warehouse-register";
import type { StoreFacts, Destination } from "@/lib/catalog/store-facts";
import { digits, status, when } from "./display";

const eur = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" });
type Evidence = StoreFacts["items"][number];
export function Availability({ item }: { item: RegisterItem }) {
  const b = item.stock;
  if (!b) return <p className="text-sm font-bold text-amber-900">Geen saldo vastgelegd</p>;
  return (
    <div>
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {(
          [
            ["Verkoopbaar", b.sellable],
            ["Overig", b.other],
            ["Gereserveerd", b.reserved],
            ["Vrij", b.free],
          ] as const
        ).map(([name, value]) => (
          <div
            key={name}
            className={name === "Vrij" ? "rounded-lg bg-accent px-2 py-1 text-brand" : "px-2 py-1"}
          >
            <dt>{name}</dt>
            <dd className="text-lg font-extrabold tabular-nums">{digits.format(value)}</dd>
          </div>
        ))}
      </dl>
      {b.shortage > 0 && (
        <p className="mt-1 font-bold text-red-800">Tekort ∙ {digits.format(b.shortage)} stuks</p>
      )}
    </div>
  );
}
export function ProductID({ item }: { item: RegisterItem }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-slate-600">
        {item.brand && (
          <>
            <bdi>{item.brand}</bdi> ·{" "}
          </>
        )}
        <bdi className="font-semibold">{item.code}</bdi>
      </p>
      <h3 className="mt-0.5 text-lg font-bold">
        <bdi>{item.title ?? "Product ontbreekt"}</bdi>
      </h3>
      <div className="mt-1 flex flex-wrap gap-1 text-sm tabular-nums">
        {item.barcodes.length ? (
          item.barcodes.map((b) => (
            <span className="rounded-md bg-slate-100 px-2 py-0.5" key={b}>
              GTIN {b}
            </span>
          ))
        ) : (
          <span className="text-slate-600">Geen bevestigde GTIN</span>
        )}
      </div>
      {item.codeIssue && (
        <p className="mt-1 text-sm font-bold text-amber-900">
          Controleer de codes. Een code is ongeldig of hoort bij meer dan één SKU.
        </p>
      )}
    </div>
  );
}
function LocationRows({ item }: { item: RegisterItem }) {
  const stock = item.stock;
  if (!stock) return null;
  return (
    <details className="pt-1 text-sm">
      <summary className="min-h-11 cursor-pointer py-3 font-bold text-brand underline underline-offset-4">
        Magazijnlocaties ({stock.bins.length})
      </summary>
      <p>Geteld per locatie. Reserveringen worden één keer op de SKU verrekend.</p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {stock.bins.map((b, i) => (
          <li key={i} className="rounded-xl bg-slate-100 p-3 leading-relaxed">
            <p className="font-bold">
              {b.name} · {b.warehouse} · {b.location ?? "Locatie onbekend"}
            </p>
            <p>
              {digits.format(b.sellable)} verkoopbaar · {digits.format(b.other)} overig
            </p>
            <p className="text-slate-600">Saldo bijgewerkt op {when(b.updated)} (Amsterdam)</p>
          </li>
        ))}
      </ul>
    </details>
  );
}
export function EvidenceRow({ record, market }: { record: Evidence; market: Destination }) {
  return (
    <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1.2fr]">
        <div>
          <dt>Brutoprijs · {market}</dt>
          <dd className="font-bold text-brand">
            {record.price_conflict
              ? "Prijzen overlappen"
              : record.price_minor !== null
                ? eur.format(record.price_minor / 100)
                : "Geen prijs bevestigd"}
          </dd>
          {record.price_until && <dd>Tot {when(record.price_until)} (Amsterdam)</dd>}
        </div>
        <div>
          <dt>Btw-indeling · {market}</dt>
          <dd className="font-bold">{record.tax_approved ? "Goedgekeurd" : "Niet bevestigd"}</dd>
        </div>
        <div>
          <dt>Publicatie per stuk</dt>
          <dd className="font-bold">{status(record.publication)}</dd>
        </div>
        <div>
          <dt>Verzendinstelling</dt>
          <dd className="font-bold">
            {record.assignments.length
              ? record.assignments.map((a, i) => (
                  <div key={i}>
                    <bdi>{a.origin}</bdi> ·{" "}
                    {a.mode === "merchant_fulfilled" ? "Verkoper" : "BORVAT"}
                  </div>
                ))
              : "Niet bevestigd"}
          </dd>
        </div>
      </dl>
    </div>
  );
}
export function ProductRow({
  item,
  inventory,
  hasStock,
  evidence,
  market,
}: {
  item: RegisterItem;
  inventory: boolean;
  hasStock: boolean;
  evidence?: Evidence;
  market: Destination;
}) {
  return (
    <article className="px-3 py-4 sm:px-5">
      <div className="grid items-start gap-3 md:grid-cols-[minmax(0,1fr)_minmax(26rem,1fr)]">
        <ProductID item={item} />
        {inventory ? (
          <Availability item={item} />
        ) : (
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            <div>
              Artikel<p className="font-bold">{status(item.productStatus)}</p>
            </div>
            <div>
              SKU<p className="font-bold">{status(item.skuStatus)}</p>
            </div>
            {hasStock && (
              <div>
                Vrij in bedrijf
                <p className="font-bold">
                  {item.stock ? digits.format(item.stock.free) : "Onbekend"}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
      {inventory ? (
        <LocationRows item={item} />
      ) : (
        <>
          {evidence && <EvidenceRow record={evidence} market={market} />}
          {item.tracking !== "none" && (
            <p className="mt-2 text-sm">Volgen per {status(item.tracking).toLowerCase()}</p>
          )}
        </>
      )}
    </article>
  );
}
