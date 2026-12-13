import { LocalLink } from "../shop/local-link";
import { useContext, useState } from "react";
import { operations } from "../../../lib/commercial/operations";
import type { CommercialDemoAdapter, DemoSnapshot } from "../../../lib/commercial/demo-adapter";
import { listProducts } from "../../../lib/commercial/product-listing";
import { cartLines } from "../../../lib/commercial/basket";
import {
  CountryContext,
  useShopCopy,
  useShopMoney,
  useShopLanguage,
  useShopText,
} from "../shop/i18n";
import { ShopContext } from "../shop/shop-context";
import { RequestList, type Command } from "./orders";

export type BuyerTab = "Producten" | "Mandje" | "Aanvragen";
/** The workbench keeps the historical, unpaid DEMO- request action separate from guest checkout. */
export function BuyerPreview({
  tab,
  selectTab,
  data,
  act,
  adapter,
}: {
  tab: BuyerTab;
  selectTab: (t: BuyerTab) => void;
  data: DemoSnapshot;
  act: Command;
  adapter: CommercialDemoAdapter;
}) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText(),
    language = useShopLanguage(),
    country = useContext(CountryContext),
    shop = useContext(ShopContext);
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState("Alles"),
    [price, setPrice] = useState(false);
  const items = listProducts(data, {
    query,
    category,
    sort: price ? "price" : "title",
    language,
    country,
  });
  const lines = cartLines(data, country),
    count = lines.reduce((n, l) => n + l.quantity, 0),
    blocked = lines.some((l) => l.issue);
  const tabs = {
    Producten: copy("Producten"),
    Mandje: t.cart + " (" + count + ")",
    Aanvragen: copy("Aanvragen"),
  };
  const [selected, setSelected] = useState("prd_001");
  const current = items.find((r) => r.product.id === selected) ?? items[0];
  return (
    <>
      <div className="op-row op-tools">
        {(Object.keys(tabs) as BuyerTab[]).map((name) => (
          <button
            type="button"
            className={name === tab ? "brv-cta" : "brv-cta-quiet"}
            key={name}
            aria-pressed={name === tab}
            onClick={() => selectTab(name)}
          >
            {tabs[name]}
          </button>
        ))}
        {shop && (
          <LocalLink className="bv-link" href={shop.link("/discover")}>
            {t.backToShop}
          </LocalLink>
        )}
      </div>
      {tab === "Aanvragen" ? (
        <RequestList
          orders={operations(data, null).orders}
          title={copy("Mijn demo-aanvragen")}
          act={act}
          adapter={adapter}
        />
      ) : tab === "Mandje" ? (
        <section className="op-panel" aria-label={t.cart}>
          <header className="op-section">
            <h2>{t.cart}</h2>
            <b>{money(lines.reduce((sum, l) => sum + l.lineTotal, 0))}</b>
          </header>
          {!lines.length && <p className="op-empty">{t.emptyCart}</p>}
          {lines.map((l) => (
            <div key={l.offerId} className="op-offer">
              <h3>{copy(l.product?.title ?? "Onbekend artikel")}</h3>
              <small>
                {copy(l.offer?.sellerName ?? "")} · <bdi>{l.offer?.skuId}</bdi> ·{" "}
                {t.perPack(l.offer?.packQuantity ?? 1)}
              </small>
              <div className="op-tools">
                <bdi>{money(l.unitPriceCents)}</bdi>
                <input
                  type="number"
                  min={1}
                  max={Math.max(l.max, 1)}
                  disabled={!!l.issue}
                  aria-label={t.quantity + " · " + copy(l.offer?.sellerName ?? "")}
                  value={l.quantity}
                  onChange={(e) =>
                    act("Mandje bijgewerkt", () =>
                      adapter.setQuantity(l.offerId, Number(e.target.value)),
                    )
                  }
                />
                <button
                  type="button"
                  className="bv-link"
                  onClick={() => act("Mandje bijgewerkt", () => adapter.setQuantity(l.offerId, 0))}
                >
                  {t.remove}
                </button>
                {l.priceChanged && (
                  <button
                    type="button"
                    className="bv-link"
                    onClick={() =>
                      act("Mandje bijgewerkt", () => adapter.setQuantity(l.offerId, l.quantity))
                    }
                  >
                    {copy("Nieuwe prijs bevestigen")}
                  </button>
                )}
              </div>
              {l.issue && <p role="alert">{copy(l.issue)}</p>}
            </div>
          ))}
          <div className="op-tools">
            <button
              type="button"
              className="brv-cta"
              disabled={blocked || !lines.length}
              onClick={() =>
                act("Demo-aanvraag ontvangen", () => {
                  adapter.submitDemoRequest();
                  selectTab("Aanvragen");
                })
              }
            >
              {copy("Bewaar demo-aanvraag")}
            </button>
            <button type="button" className="brv-cta-quiet" disabled>
              {copy("Betalen niet beschikbaar")}
            </button>
          </div>
        </section>
      ) : (
        <div className="op-layout">
          <section className="op-panel">
            <header className="op-section">
              <h2>{copy("Productresultaten")}</h2>
              <b>{t.results(items.length)}</b>
            </header>
            <div className="op-filters">
              <label>
                <input
                  type="search"
                  value={query}
                  aria-label={t.searchLabel}
                  placeholder={t.searchLabel}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <select
                aria-label={t.category}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {["Alles", ...new Set(data.products.map((p) => p.category))].map((s) => (
                  <option key={s} value={s}>
                    {copy(s)}
                  </option>
                ))}
              </select>
              <select
                aria-label={copy("Sorteer")}
                value={price ? "price" : "title"}
                onChange={(e) => setPrice(e.target.value === "price")}
              >
                <option value="title">{t.sortTitle}</option>
                <option value="price">{t.sortPrice}</option>
              </select>
            </div>
            {!items.length && (
              <p role="status" className="op-empty">
                {t.noResults}
              </p>
            )}
            <ul>
              {items.map((row) => (
                <li data-testid="product" key={row.product.id}>
                  <button
                    type="button"
                    className="op-item"
                    aria-pressed={current === row}
                    onClick={() => setSelected(row.product.id)}
                  >
                    <b>{copy(row.product.title)}</b> <bdi>{money(row.offer.priceCents)}</bdi>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {current && (
            <section className="op-panel op-chosen">
              <header className="op-section">
                <h2>{copy(current.product.title)}</h2>
              </header>
              <small>{copy("Originele afbeelding niet beschikbaar")}</small>
              {current.offers.map((o) => (
                <div key={o.id} className="op-offer">
                  <h3>{copy(o.sellerName)}</h3>
                  <small>
                    <bdi>{o.skuId}</bdi> · {t.perPack(o.packQuantity)} · {money(o.priceCents)}
                  </small>
                  <button
                    type="button"
                    className="brv-cta-quiet"
                    disabled={!o.availabilityExample}
                    onClick={() =>
                      act("Mandje bijgewerkt", () =>
                        adapter.setQuantity(
                          o.id,
                          (lines.find((l) => l.offerId === o.id)?.quantity ?? 0) + 1,
                        ),
                      )
                    }
                  >
                    {o.availabilityExample ? copy("Voeg toe") : t.outOfStock} · {copy(o.sellerName)}
                  </button>
                </div>
              ))}
            </section>
          )}
        </div>
      )}
    </>
  );
}
