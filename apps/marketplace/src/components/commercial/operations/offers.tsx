import { useState } from "react";
import { Check, History, Search, Undo2 } from "lucide-react";
import { parseDemoPrice, type CommercialDemoAdapter } from "../../../lib/commercial/demo-adapter";
import { changeLabels } from "../../../lib/commercial/offer-history";
import {
  filterOffers,
  type Listing,
  type Activity,
  type OfferFilter,
} from "../../../lib/commercial/operations";
import { useShopCopy, useShopMoney, useShopLanguage, useShopDate, useShopText } from "../shop/i18n";
import { ProductImage } from "../shop/shop-parts";
import type { Command } from "./orders";

const stateLabels = {
  published: "Zichtbaar",
  draft: "Concept",
  review: "Ter beoordeling",
  soldOut: "Uitverkocht",
  all: "Alles",
} as const;
type Controls = { adapter: CommercialDemoAdapter; act: Command; admin: boolean };
function ListingRow({ offer: o, admin, act, adapter }: Controls & { offer: Listing }) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText(),
    language = useShopLanguage();
  const numeric = (o.priceCents / 100).toFixed(2);
  const initial = ["nl", "de", "fr"].includes(language) ? numeric.replace(".", ",") : numeric;
  const [price, setPrice] = useState(initial);
  const hasEdits = price !== initial;
  const priceId = "price-" + o.id;
  return (
    <div className="op-offer rounded-xl" data-testid={"ops-" + o.id}>
      <div className="op-offer-info">
        <div className="op-photo">
          <ProductImage seed={o.productId} sku={o.skuId} title="" />
        </div>
        <div>
          <h3>{copy(o.title)}</h3>
          <small>
            {o.variant !== "Voorbeeldvariant" && copy(o.variant) + " · "}
            {t.perPack(o.packQuantity)} · {copy(o.sellerName)}
          </small>
          <small>
            <bdi>{o.skuId}</bdi>
          </small>
        </div>
        <div className="op-meta">
          <span className={"op-state " + o.state}>{copy(stateLabels[o.state])}</span>
          <small>
            {o.availabilityExample ? copy("Voorraad") + " " + o.availabilityExample : t.outOfStock}
          </small>
        </div>
      </div>
      {admin ? (
        <div className="op-tools">
          <bdi>{money(o.priceCents)}</bdi>
          <button
            type="button"
            className="brv-cta-quiet"
            data-testid={"return-" + o.id}
            onClick={() => act("Teruggestuurd naar concept", () => adapter.moderate(o.id, "draft"))}
          >
            <Undo2 aria-hidden size={16} />
            {copy("Terug naar concept")}
          </button>
          <button
            type="button"
            className="brv-cta"
            data-testid={"publish-" + o.id}
            onClick={() => act("Aanbieding gepubliceerd", () => adapter.moderate(o.id, "publish"))}
          >
            <Check aria-hidden size={16} />
            {copy("Publiceer in demo")}
          </button>
        </div>
      ) : (
        <form
          className="op-tools"
          onSubmit={(e) => {
            e.preventDefault();
            act("Prijs in concept gezet", () =>
              adapter.setOfferPrice(o.id, parseDemoPrice(price.trim())),
            );
          }}
        >
          <label className="op-price" htmlFor={priceId}>
            <span className="sr-only">{copy("Voorbeeldprijs in euro")}</span>
            <span aria-hidden>€</span>
            <input
              id={priceId}
              data-testid={priceId}
              dir="ltr"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <button
            type="submit"
            className="brv-cta-quiet"
            disabled={!hasEdits && o.state === "draft"}
            data-testid={"draft-" + o.id}
          >
            {copy("Bewaar concept")}
          </button>
          {o.state === "draft" && (
            <button
              type="button"
              className="brv-cta"
              disabled={hasEdits}
              data-testid={"review-" + o.id}
              onClick={() => act("Ter beoordeling ingediend", () => adapter.requestReview(o.id))}
            >
              {copy("Vraag beoordeling")}
            </button>
          )}
        </form>
      )}
    </div>
  );
}

export function OffersPanel({ activity, ...controls }: Controls & { activity: Activity }) {
  const { admin } = controls,
    copy = useShopCopy(),
    t = useShopText(),
    language = useShopLanguage(),
    { offers, totals } = activity;
  const [filter, setFilter] = useState<OfferFilter>(admin ? "review" : "all"),
    [query, setQuery] = useState(""),
    [size, setSize] = useState(6);
  const rows = filterOffers(offers, filter, query, language);
  const title = copy(admin ? "Aanbodbeoordeling" : "Mijn aanbiedingen");
  return (
    <section className="op-panel" aria-label={title} data-testid="ops-offers">
      <header className="op-section">
        <h2>{title}</h2>
        <b>{t.results(rows.length)}</b>
      </header>
      {!admin && (
        <div className="op-panel-info">
          <p>
            {copy(
              "Na een prijswijziging verdwijnt het aanbod tot de volgende goedkeuring uit de winkel.",
            )}
          </p>
          <p>
            <bdi>{totals.skus} SKU</bdi> · {totals.review}{" "}
            {copy("Ter beoordeling").toLocaleLowerCase(language)} · {totals.soldOut}{" "}
            {copy("Uitverkocht").toLocaleLowerCase(language)}
          </p>
        </div>
      )}
      {(!admin || totals.review > 0) && (
        <div className="op-filters">
          <label>
            <Search size={18} aria-hidden />
            <input
              data-testid="ops-search"
              type="search"
              value={query}
              placeholder={copy("Zoek op product of SKU")}
              aria-label={copy("Zoek op product of SKU")}
              onChange={(e) => {
                setQuery(e.target.value);
                setSize(6);
              }}
            />
          </label>
          {!admin && (
            <select
              value={filter}
              aria-label={copy("Status aanbod")}
              data-testid="ops-filter"
              onChange={(e) => {
                setFilter(e.target.value as OfferFilter);
                setSize(6);
              }}
            >
              {(["all", "published", "draft", "review", "soldOut"] as const).map((f) => (
                <option key={f} value={f}>
                  {copy(stateLabels[f])}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {!rows.length && (
        <p role="status" className="op-empty">
          {admin && !totals.review ? copy("Geen aanbiedingen in de wachtrij.") : t.noResults}
        </p>
      )}
      {rows.slice(0, size).map((o) => (
        <ListingRow
          key={[o.id, o.state, o.priceCents, language].join("/")}
          offer={o}
          {...controls}
        />
      ))}
      {rows.length > size && (
        <button
          type="button"
          className="bv-link op-more"
          data-testid="ops-show-more"
          onClick={() => setSize((s) => s + 6)}
        >
          {copy("Meer tonen")} ({rows.length - size})
        </button>
      )}
    </section>
  );
}

export function OfferHistory({ activity }: { activity: Activity }) {
  const date = useShopDate(),
    copy = useShopCopy(),
    money = useShopMoney();
  const [size, setSize] = useState(5);
  const byId = new Map(activity.offers.map((o) => [o.id, o]));
  return (
    <section className="op-panel op-events" data-testid="ops-history">
      <header className="op-section">
        <h2>
          <History aria-hidden size={20} />
          {copy("Wijzigingen")}
        </h2>
      </header>
      {!activity.events.length && (
        <div className="op-empty">
          {copy("Hier zie je straks prijswijzigingen en beoordelingen.")}
        </div>
      )}
      <ol>
        {activity.events.slice(0, size).map((event, i) => {
          const offer = byId.get(event.id);
          return (
            <li key={activity.events.length - i}>
              <b>{copy(changeLabels[event.kind])}</b>
              <small>
                {copy(offer?.title ?? event.skuId)} · {copy(offer?.sellerName ?? event.sellerId)}
              </small>
              <small>
                {event.previousCents !== event.priceCents && (
                  <>
                    <s>{money(event.previousCents)}</s>{" "}
                  </>
                )}
                {money(event.priceCents)} ·{" "}
                <time dateTime={event.at}>{date.format(new Date(event.at))}</time>
              </small>
            </li>
          );
        })}
      </ol>
      {activity.events.length > size && (
        <button type="button" className="bv-link op-more" onClick={() => setSize((s) => s + 5)}>
          {copy("Meer tonen")} ({activity.events.length - size})
        </button>
      )}
    </section>
  );
}
