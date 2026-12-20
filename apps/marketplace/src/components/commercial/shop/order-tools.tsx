import { formattedRange } from "./delivery-date";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Download, Printer, RotateCw } from "lucide-react";
import {
  currentPurchaseOffer,
  orderSummary,
  type PurchaseLine,
  type PurchaseSummary,
} from "../../../lib/commercial/order-summary";
import { useShop, productLink } from "./shop-context";
import {
  CountryContext,
  useShopCopy,
  useShopMoney,
  useShopLanguage,
  useShopDate,
  useShopText,
  countryNames,
} from "./i18n";
import { LocalLink } from "./local-link";
import { BorvatMark } from "./brand";

export function BuyAgain({ line }: { line: PurchaseLine }) {
  const { snapshot, link, route } = useShop(),
    money = useShopMoney(),
    copy = useShopCopy();
  if (!snapshot.restored || snapshot.operator || snapshot.connectionError) return null;
  const offer = currentPurchaseOffer(line, snapshot.offers, route.country);
  if (!offer)
    return (
      <span className="mt-1 block text-xs text-muted-foreground">
        {copy("Geen actuele aanbieding bij deze verkoper.")}
      </span>
    );
  return (
    <LocalLink
      data-testid={"buy-again-" + line.offerId}
      className="mt-1 inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-primary underline underline-offset-2"
      href={productLink(link, offer)}
    >
      <RotateCw size={13} aria-hidden className="shrink-0" />
      <span>
        {copy("Opnieuw kopen")} · {copy("Prijs nu")}{" "}
        <bdi className="whitespace-nowrap">{money(offer.priceCents)}</bdi>
      </span>
    </LocalLink>
  );
}

function Paper({ value: s }: { value: PurchaseSummary }) {
  const money = useShopMoney(),
    date = useShopDate(),
    copy = useShopCopy(),
    language = useShopLanguage(),
    t = useShopText(s.country);
  const status = s.expiredCharge
    ? copy(
        s.expiredCharge.state === "confirmed"
          ? "Late betaling terugbetaald"
          : "Late betaling in onderzoek",
      )
    : s.payment === "not_executed"
      ? copy("Niet uitgevoerd")
      : s.refunds.some((r) => r.source === "accounting")
        ? copy("Testterugbetaling geboekt")
        : s.refundedCents > 0 && s.afterRefundCents > 0
          ? copy("Gedeeltelijk terugbetaald")
          : copy(s.payment);
  return (
    <article
      className="bv-paper"
      data-testid="order-paper"
      lang={language + "-" + s.country}
      dir={language === "ar" ? "rtl" : "ltr"}
    >
      <header>
        <BorvatMark />
        <b>{copy("TESTOMGEVING")}</b>
      </header>
      <h1>{copy("Besteloverzicht")}</h1>
      <p>{copy("Alleen testgegevens. Dit overzicht is geen factuur of betaalbewijs.")}</p>
      <dl className="bv-paper-meta">
        <div>
          <dt>{t.orderNumber}</dt>
          <dd>
            <bdi dir="ltr">{s.orderId}</bdi>
          </dd>
        </div>
        <div>
          <dt>{copy("Geplaatst op")}</dt>
          <dd>{date.format(new Date(s.createdAt))}</dd>
        </div>
        <div>
          <dt>{t.country}</dt>
          <dd>{copy(countryNames[s.country])}</dd>
        </div>
        <div>
          <dt>{copy("Betaling:")}</dt>
          <dd>{status}</dd>
        </div>
      </dl>
      {s.cancelled && <h2>{copy("Testbestelling geannuleerd")}</h2>}
      <table>
        <thead>
          <tr>
            <th>{copy("Product")}</th>
            <th>{copy("Eenheidsprijs")}</th>
            <th>{copy("Aantal verpakkingen")}</th>
            <th>{t.total}</th>
          </tr>
        </thead>
        <tbody>
          {s.lines.map((l, i) => (
            <tr key={i}>
              <td>
                <b>{copy(l.product)}</b>
                <small>
                  {copy(l.shop)} · {l.variant && copy(l.variant) + " · "}
                  {t.perPack(l.packQuantity)}
                </small>
                <small>
                  <bdi>{l.sku}</bdi>
                </small>
                {l.recalledAt && (
                  <small data-testid="summary-recall">
                    <strong>
                      {copy("Teruggeroepen artikel")} ·{" "}
                      <time dateTime={l.recalledAt}>{date.format(new Date(l.recalledAt))}</time>
                    </strong>
                  </small>
                )}
                {l.returnRequested > 0 && (
                  <small>
                    {copy("Aangemeld voor retour")} · {l.returnRequested}
                  </small>
                )}
              </td>
              <td>{money(l.unitPriceCents)}</td>
              <td>{l.quantity}</td>
              <td>
                <bdi>{money(l.totalCents)}</bdi>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="bv-paper-ending">
        <dl>
          <div>
            <dt>{t.subtotal}</dt>
            <dd>{money(s.subtotalCents)}</dd>
          </div>
          <div>
            <dt>
              {t.shipping} · {s.shippingMethod === "express" ? t.express : t.standard}
            </dt>
            <dd>{money(s.shippingCents)}</dd>
          </div>
          {s.estimate && (
            <div>
              <dt>{copy("Schatting bij bestelling")}</dt>
              <dd className="bv-delivery-dates">
                <bdi>{formattedRange(s.estimate, language, s.country, true)}</bdi>
              </dd>
            </div>
          )}
          <div className="bv-paper-strong">
            <dt>{copy("Oorspronkelijk totaal")}</dt>
            <dd>{money(s.totalCents)}</dd>
          </div>
          <div>
            <dt>{t.vatIncluded}</dt>
            <dd>{s.vatIncludedCents === null ? "—" : money(s.vatIncludedCents)}</dd>
          </div>
          {s.expiredCharge?.state === "confirmed" && (
            <div>
              <dt>{copy("Terugbetaling na annulering")}</dt>
              <dd>
                <bdi>{money(-s.expiredCharge.amountCents)}</bdi>
              </dd>
            </div>
          )}
          {s.refunds.map((r, i) => (
            <div key={i} className="bv-credit-row">
              <dt>
                {copy(
                  r.source === "accounting"
                    ? "Testterugbetaling geboekt"
                    : "Terugbetaling bevestigd",
                )}{" "}
                · {copy(r.seller)}
                {r.skuId && (
                  <small>
                    {copy("Retour")} {r.round} · {r.units} × <bdi>{r.skuId}</bdi>
                    {r.shippingCents > 0 && (
                      <>
                        {" "}
                        · {copy("Waarvan verzendkosten")} <bdi>{money(r.shippingCents)}</bdi>
                      </>
                    )}
                  </small>
                )}
              </dt>
              <dd>
                <bdi>{money(-r.amountCents)}</bdi>
              </dd>
            </div>
          ))}
          {s.refundedCents > 0 && (
            <div className="bv-paper-strong">
              <dt>{copy("Bedrag na terugbetaling")}</dt>
              <dd>{money(s.afterRefundCents)}</dd>
            </div>
          )}
        </dl>
        <footer>
          {copy("Geen echt geld overgemaakt.")} {copy("Zonder naam, adres of contactgegevens.")}
        </footer>
      </div>
    </article>
  );
}

export function OrderTools({ order }: { order: Parameters<typeof orderSummary>[0] }) {
  const copy = useShopCopy(),
    [error, setError] = useState(false);
  const language = useShopLanguage();
  const summary = orderSummary(order);
  if (typeof document === "undefined") return null;
  if (!summary)
    return "portions" in order ? (
      <section className="rounded-xl border border-border bg-card p-4 text-sm">
        <h2 className="text-base font-bold">{copy("Besteloverzicht")}</h2>
        <p
          className="mt-1 text-muted-foreground"
          role="status"
          data-testid="order-tools-unavailable"
        >
          {copy(
            "We kunnen dit overzicht nog niet bevestigen. Vernieuw de status om het opnieuw te proberen.",
          )}
        </p>
      </section>
    ) : null;
  const save = () => {
    setError(false);
    try {
      const blob = new Blob([JSON.stringify(summary, null, 2) + "\n"], {
        type: "application/json;charset=utf-8",
      });
      const href = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = href;
      a.download = "BORVAT-" + summary.orderId + ".json";
      document.body.append(a);
      try {
        a.click();
      } finally {
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(href), 30000);
      }
    } catch {
      setError(true);
    }
  };
  return (
    <div data-testid="order-tools" className="rounded-xl border border-border bg-card p-4 text-sm">
      <h2 className="text-base font-bold">{copy("Besteloverzicht")}</h2>
      {summary.estimate && !summary.cancelled && (
        <p
          className="mt-1 text-sm"
          data-testid="order-delivery-window"
          data-from={summary.estimate.from}
          data-to={summary.estimate.to}
        >
          {copy("Schatting bij bestelling")} ·{" "}
          <strong>
            <bdi>{formattedRange(summary.estimate, language, summary.country, true)}</bdi>
          </strong>
        </p>
      )}
      <p className="mt-1 text-xs text-muted-foreground">
        {copy("Zonder naam, adres of contactgegevens.")}
      </p>
      <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
        <button
          type="button"
          className="inline-flex min-h-10 items-center gap-2 text-start font-semibold text-primary underline underline-offset-2"
          data-testid="print-summary"
          onClick={() => window.print()}
        >
          <Printer aria-hidden size={17} className="shrink-0" />
          {copy("Afdrukken of opslaan als pdf")}
        </button>
        <button
          type="button"
          data-testid="download-summary"
          className="inline-flex min-h-10 items-center gap-2 text-start font-semibold text-primary underline underline-offset-2"
          onClick={save}
        >
          <Download aria-hidden size={17} className="shrink-0" />
          {copy("Bestelgegevens downloaden (JSON)")}
        </button>
      </div>
      {error && <p role="alert">{copy("Downloaden is niet gelukt. Probeer het opnieuw.")}</p>}
      {createPortal(
        <CountryContext.Provider value={summary.country}>
          <Paper value={summary} />
        </CountryContext.Provider>,
        document.body,
      )}
    </div>
  );
}
