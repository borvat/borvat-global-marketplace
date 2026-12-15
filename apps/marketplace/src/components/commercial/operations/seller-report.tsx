import { useEffect, useState } from "react";
import { ChartNoAxesCombined, ChevronDown, FileDown, ArrowRight } from "lucide-react";
import { commerceApi, CommerceApiError } from "../../../lib/commercial/server-adapter";
import {
  calculationLabels,
  salesInterval,
  validSalesDates,
  readSales,
  salesCsv,
  salesGroup,
  type ReportFilter,
  type SalesReport,
  type SalesGroup,
} from "../../../lib/commercial/sales-report";
import { COUNTRIES } from "../../../../../../packages/markets/index.mjs";
import {
  countryNames,
  useShopMoney,
  useShopCopy,
  useShopDate,
  useShopText,
  useShopLanguage,
} from "../shop/i18n";

const statusNames: Record<SalesGroup, string> = {
  matched: "Overeenkomend",
  pending: "Nog niet compleet",
  review: "Nakijken",
  cancelled: "Vervallen orders",
  unconfigured: "Geen testvoorwaarden",
};
const groups = Object.keys(statusNames) as SalesGroup[];
const pageSize = 8;
const invalidRange = "Kies een periode van maximaal 31 dagen.";
const unavailable =
  "Dit overzicht is niet beschikbaar. Controleer de winkel en probeer het opnieuw.";
type Props = {
  admin: boolean;
  shops: { id: string; name: string }[];
  busy: boolean;
  version: object;
  showOrder: (id: string) => void;
};
function ReportRows({
  data,
  busy,
  showOrder,
}: { data: SalesReport } & Pick<Props, "busy" | "showOrder">) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText(),
    lang = useShopLanguage();
  const [status, select] = useState<SalesGroup | "all">("all"),
    [page, setPage] = useState(1);
  const rows = data.rows.filter((r) => status === "all" || status === salesGroup(r.state));
  const pages = Math.ceil(rows.length / pageSize);
  const start = (page - 1) * pageSize;
  return (
    <section className="op-report-rows" aria-label={copy("Regels in het overzicht")}>
      <div className="op-report-nav">
        <label>
          {copy("Selectie en status")}
          <select
            value={status}
            data-testid="sales-status"
            onChange={(e) => {
              setPage(1);
              select(e.target.value as typeof status);
            }}
          >
            <option value="all">
              {copy("Alle statussen")} · {data.rows.length}
            </option>
            {groups
              .filter((g) => data.counts[g] > 0)
              .map((g) => (
                <option key={g} value={g}>
                  {copy(statusNames[g])} · {data.counts[g]}
                </option>
              ))}
          </select>
        </label>
        {pages > 1 && (
          <div>
            <button
              type="button"
              className="bv-link"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              data-testid="sales-previous"
            >
              {copy("Vorige regels")}
            </button>
            <bdi role="status">
              {page} / {pages}
            </bdi>
            <button
              type="button"
              className="bv-link"
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
              data-testid="sales-next"
            >
              {copy("Volgende regels")}
            </button>
          </div>
        )}
      </div>
      <ul>
        {rows.slice(start, start + pageSize).map((row) => (
          <li key={row.order} data-testid="sales-row" data-state={row.state}>
            <div>
              <bdi className="op-sale-id">{row.order}</bdi>
              <small>
                <time dateTime={row.date}>
                  {new Intl.DateTimeFormat(lang + "-" + row.country, {
                    dateStyle: "medium",
                    timeZone: "UTC",
                  }).format(new Date(row.date + "T12:00Z"))}
                </time>{" "}
                · {copy(countryNames[row.country])}
              </small>
            </div>
            <div>
              <strong>{copy(calculationLabels[row.state])}</strong>
              {row.state === "matched" && (
                <small>
                  <bdi>{row.version}</bdi> ·{" "}
                  {new Intl.NumberFormat(lang, {
                    style: "percent",
                    maximumFractionDigits: 2,
                  }).format(row.itemsBps / 10000)}
                </small>
              )}
            </div>
            {row.state === "matched" ? (
              <dl>
                <div>
                  <dt>{copy("Factuur")}</dt>
                  <dd>
                    <bdi>{money(row.invoiceCents)}</bdi>
                  </dd>
                </div>
                <div>
                  <dt>{t.shipping}</dt>
                  <dd>
                    <bdi>{money(row.shippingCents)}</bdi>
                  </dd>
                </div>
                <div>
                  <dt>{copy("Creditnota")}</dt>
                  <dd>
                    <bdi>{money(row.creditCents)}</bdi>
                  </dd>
                </div>
                <div>
                  <dt>{copy("Commissie na retour")}</dt>
                  <dd>
                    <bdi>{money(row.netFeeCents)}</bdi>
                  </dd>
                </div>
                <div>
                  <dt>{copy("Na aftrek van de commissie")}</dt>
                  <dd>
                    <bdi>{money(row.residualCents)}</bdi>
                  </dd>
                </div>
              </dl>
            ) : (
              <div />
            )}
            <button
              className="bv-link"
              type="button"
              disabled={busy}
              data-testid={"sales-go-" + row.order}
              aria-label={copy("Naar bestelling") + " " + row.order}
              onClick={() => showOrder(row.order)}
            >
              {copy("Naar bestelling")}
              <ArrowRight size={16} aria-hidden className="bv-forward" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
function Output({
  data,
  busy,
  showOrder,
}: { data: SalesReport } & Pick<Props, "busy" | "showOrder">) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    date = useShopDate(),
    language = useShopLanguage();
  const day = new Intl.DateTimeFormat(language + "-" + (data.country ?? "NL"), {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const from = day.format(new Date(data.from + "T12:00Z")),
    through = day.format(new Date(data.through + "T12:00Z"));
  const [failed, setFailed] = useState(false);
  const download = () => {
    setFailed(false);
    try {
      const url = URL.createObjectURL(
        new Blob([salesCsv(data)], { type: "text/csv;charset=utf-8" }),
      );
      try {
        const link = document.createElement("a");
        link.href = url;
        link.download =
          [
            "BORVAT-TEST",
            data.seller,
            data.country ?? "EU",
            data.from,
            data.through,
            data.revision.slice(0, 10),
          ]
            .join("-")
            .replaceAll(":", "-") + ".csv";
        document.body.append(link);
        try {
          link.click();
        } finally {
          link.remove();
        }
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch {
      setFailed(true);
    }
  };
  const figures = [
    ["invoiceCents", "Factuurbedragen"],
    ["creditCents", "Creditnota’s"],
    ["netFeeCents", "Voorbeeldcommissie na retour"],
    ["residualCents", "Voorbeeld na commissie"],
  ] as const;
  return (
    <div data-testid="sales-result">
      <h3 data-testid="sales-interval">
        <time dateTime={data.from}>{from}</time>
        {data.from !== data.through && (
          <>
            {" "}
            – <time dateTime={data.through}>{through}</time>
          </>
        )}
        {" · "}
        {copy(data.country ? countryNames[data.country] : "Alle bestemmingen")}
      </h3>
      <p role="status" className="op-report-timestamp">
        {copy("Berekening op")} <time dateTime={data.asOf}>{date.format(new Date(data.asOf))}</time>
        {" · "}
        <bdi>{data.seller}</bdi>
        {" · "}
        <bdi>{data.revision.slice(0, 10)}</bdi>
      </p>
      {!data.rows.length ? (
        <p data-testid="sales-empty">{copy("Geen bestellingen in deze periode.")}</p>
      ) : (
        <>
          <dl className="op-report-counts">
            {groups
              .filter((g) => g === "matched" || data.counts[g] > 0)
              .map((g) => (
                <div key={g} data-type={g}>
                  <dt>{copy(statusNames[g])}</dt>
                  <dd data-testid={"sales-count-" + g}>{data.counts[g]}</dd>
                </div>
              ))}
          </dl>
          {data.counts.matched > 0 ? (
            <dl className="op-report-values">
              {figures.map(([field, label]) => (
                <div key={field}>
                  <dt>{copy(label)}</dt>
                  <dd data-testid={"sales-" + field} data-cents={data.totals[field]}>
                    <bdi>{money(data.totals[field])}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p>{copy("Geen overeenkomende bedragen om op te tellen.")}</p>
          )}
          <p>
            {copy(
              "Alleen bestellingen met overeenkomende testbedragen tellen mee. Andere bedragen blijven leeg.",
            )}
          </p>
          <div className="op-report-export">
            <button
              className="brv-cta-quiet"
              data-testid="sales-download"
              type="button"
              disabled={busy}
              onClick={download}
            >
              <FileDown size={18} aria-hidden />
              {copy("Alle regels downloaden (CSV)")}
            </button>
            <small>
              {copy("Regels in CSV")} {data.rows.length} ·{" "}
              {copy("Bedragen in de CSV staan in eurocenten.")}
            </small>
          </div>
          {failed && <p role="alert">{copy("Downloaden is niet gelukt. Probeer het opnieuw.")}</p>}
          <ReportRows data={data} busy={busy} showOrder={showOrder} />
        </>
      )}
    </div>
  );
}

function Statement({ shops, busy, showOrder, version, admin }: Props) {
  const copy = useShopCopy();
  const [filter, setFilter] = useState<ReportFilter>(() => ({
    seller: shops[0].id,
    country: null,
    ...salesInterval(new Date()),
  }));
  const [request, submit] = useState<ReportFilter | null>(filter);
  const [response, setResponse] = useState<{
    request: ReportFilter;
    version: object;
    data?: SalesReport;
    error?: string;
  } | null>(null);
  const merchant = shops.find((s) => s.id === filter.seller);
  const valid = !!merchant && validSalesDates(filter);
  const current = response?.request === request && response.version === version ? response : null;
  const loading = request && !current;
  const change = (fields: Partial<ReportFilter>) => {
    setFilter({ ...filter, ...fields });
    submit(null);
  };
  useEffect(() => {
    if (!request || !valid) return;
    let active = true;
    const args = new URLSearchParams({
      seller: request.seller,
      from: request.from,
      through: request.through,
    });
    if (request.country) args.set("country", request.country);
    void commerceApi<unknown>("seller-report?" + args)
      .then((raw) => {
        if (active) setResponse({ request, version, data: readSales(raw, request) });
      })
      .catch((error) => {
        if (!active) return;
        const message =
          error instanceof CommerceApiError && error.code === "NARROW_SALES_PERIOD"
            ? "Meer dan 5.000 bestellingen. Kies een kortere periode of één bezorgland."
            : unavailable;
        setResponse({ request, version, error: message });
      });
    return () => {
      active = false;
    };
  }, [version, valid, request]);
  return (
    <>
      <p>
        {copy(
          "Testberekening op besteldatum in Amsterdamse tijd. Latere retouren veranderen dit overzicht. Geen uitbetaling.",
        )}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) submit({ ...filter });
        }}
      >
        <fieldset className="op-report-scope" disabled={busy}>
          {admin && (
            <label>
              {copy("Verkoper")}
              <select
                value={filter.seller}
                data-testid="sales-seller"
                onChange={(e) => change({ seller: e.currentTarget.value })}
              >
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {copy(s.name)} · {s.id}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {copy("Van datum")}
            <input
              type="date"
              data-testid="sales-from"
              value={filter.from}
              required
              onChange={(e) => change({ from: e.currentTarget.value })}
            />
          </label>
          <label>
            {copy("Tot en met datum")}
            <input
              type="date"
              data-testid="sales-through"
              value={filter.through}
              required
              onChange={(e) => change({ through: e.currentTarget.value })}
            />
          </label>
          <label>
            {copy("Bezorgland")}
            <select
              value={filter.country ?? ""}
              data-testid="sales-country"
              onChange={(e) =>
                change({ country: (e.currentTarget.value || null) as ReportFilter["country"] })
              }
            >
              <option value="">{copy("Alle bestemmingen")}</option>
              {COUNTRIES.map((k) => (
                <option key={k} value={k}>
                  {copy(countryNames[k])}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
        <div className="op-report-tools">
          <button
            type="button"
            className="bv-link"
            disabled={busy}
            data-testid="sales-month"
            onClick={() => change(salesInterval(new Date()))}
          >
            {copy("Deze maand")}
          </button>
          <button
            type="button"
            className="bv-link"
            disabled={busy}
            data-testid="sales-previous-month"
            onClick={() => change(salesInterval(new Date(), true))}
          >
            {copy("Vorige maand")}
          </button>
          <button
            type="submit"
            className="brv-cta"
            disabled={busy || !!loading || !valid}
            data-testid="sales-run"
          >
            {copy("Overzicht ophalen")}
          </button>
        </div>
      </form>
      {!valid ? (
        <p role="alert" data-testid="sales-dates-error">
          {copy(merchant ? invalidRange : unavailable)}
        </p>
      ) : current?.error ? (
        <p role="alert">{copy(current.error)}</p>
      ) : loading ? (
        <p role="status">{copy("Overzicht ophalen…")}</p>
      ) : (
        current?.data && (
          <Output
            key={current.data.revision}
            data={current.data}
            busy={busy}
            showOrder={showOrder}
          />
        )
      )}
    </>
  );
}
export function SellerReport(props: Props) {
  const [show, toggle] = useState(false),
    copy = useShopCopy();
  if (!props.shops.length) return null;
  return (
    <details
      className="op-panel op-sales"
      data-testid="sales-panel"
      onToggle={(e) => toggle(e.currentTarget.open)}
    >
      <summary data-testid="sales-open">
        <ChartNoAxesCombined size={20} aria-hidden />
        {copy("Verkoopoverzicht per winkel")}
        <ChevronDown size={18} aria-hidden />
      </summary>
      {show && <Statement {...props} />}
    </details>
  );
}
