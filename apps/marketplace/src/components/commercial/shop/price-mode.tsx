import { useState } from "react";
import { Info, Truck } from "lucide-react";
import { ProductImage } from "./shop-parts";
import { LocalLink } from "./local-link";
import type { overLimit } from "../../../lib/commercial/product-listing";
import { useShopCopy, countryNames, useShopMoney } from "./i18n";
import { useShop } from "./shop-context";
import { ShopDialog } from "./shop-header";

export function PriceMode() {
  const { route, navigate, link } = useShop();
  const copy = useShopCopy();
  const [info, setInfo] = useState(false);
  const totals = route.withDelivery || route.gifts;
  return (
    <div
      className="bv-cost-controls"
      data-active={route.withDelivery || undefined}
      data-testid="price-mode"
    >
      {!route.gifts && (
        <button
          data-testid="delivery-toggle"
          className="bv-cost-toggle"
          role="switch"
          aria-checked={route.withDelivery}
          type="button"
          onClick={() =>
            navigate(link("/discover", { price: route.withDelivery ? null : "delivered" }))
          }
        >
          <span aria-hidden />
          <Truck aria-hidden size={20} />
          {copy("Bezorgkosten meetellen")}
        </button>
      )}
      <button
        type="button"
        className="bv-cost-help"
        data-testid="explain-sort"
        onClick={() => setInfo(true)}
        aria-haspopup="dialog"
      >
        <Info size={16} aria-hidden />
        {copy("Zo rangschikken we")}
      </button>
      {route.withDelivery && (
        <p role="status" data-testid="delivery-basis">
          <strong>{copy(countryNames[route.country])} · </strong>
          {copy(
            "Prijsfilters en sortering gelden voor één artikel of verpakking met standaardbezorging. Alleen leverbare artikelen.",
          )}
        </p>
      )}
      {info && (
        <ShopDialog title={copy("Zo rangschikken we")} close={() => setInfo(false)}>
          <div className="bv-sort-info">
            <h3>{copy("Welk aanbod zie je?")}</h3>
            {route.gifts && (
              <p>
                {copy(
                  "In de cadeauzoeker tellen we bezorging altijd mee. Het totaal moet binnen je budget vallen en de verwachte bezorgperiode eindigt uiterlijk op je gekozen datum.",
                )}
              </p>
            )}

            <p>
              {copy(
                totals
                  ? "Met bezorgkosten telt het laagste totaal voor één los besteld artikel of één verpakking. In je mandje kan de bezorgprijs veranderen."
                  : "Per product tonen we één aanbod dat past bij je filters en bezorgland. Een leverbaar aanbod gaat voor. Daarna telt de laagste artikelprijs.",
              )}
            </p>
            <p>
              {copy(
                totals
                  ? "Bij gelijke totalen gaat de laagste artikelprijs voor. Is die ook gelijk, dan bepaalt de vaste aanbodcode de volgorde."
                  : "Bij dezelfde artikelprijs gebruiken we de vaste aanbodcode.",
              )}
            </p>
            <h3>{copy("Hoe staan de producten op een rij?")}</h3>
            <p>
              {copy(
                "Standaard sorteren we op productnaam in je taal. Je kunt ook op prijs sorteren. Bij een gelijke waarde gebruiken we de productcode.",
              )}
            </p>
            <p>
              {copy("Geen betaalde posities in deze testwinkel. De commissie speelt geen rol.")}
            </p>
          </div>
        </ShopDialog>
      )}
    </div>
  );
}

export function LimitHint({ hint }: { hint: NonNullable<ReturnType<typeof overLimit>> }) {
  const { link } = useShop();
  const copy = useShopCopy(),
    money = useShopMoney();
  const { product, offer, delivered, limit, difference } = hint;
  return (
    <div className="bv-price-hint">
      <div className="bv-limit-item">
        <ProductImage seed={product.id} sku={offer.skuId} title="" priority />
        <div>
          <strong>{copy(product.title)}</strong>
          {offer.variant !== "Voorbeeldvariant" && <p>{copy(offer.variant)}</p>}
          <p>
            {copy("Product")} <bdi>{money(offer.priceCents)}</bdi> + {copy("Bezorging")}{" "}
            <bdi>{money(delivered.shippingCents)}</bdi>
          </p>
        </div>
      </div>
      <dl>
        <div>
          <dt>{copy("Laagste totaal met bezorging")}</dt>
          <dd>
            <bdi>{money(delivered.totalCents)}</bdi>
          </dd>
        </div>
        <div>
          <dt>{copy("Je maximum")}</dt>
          <dd>
            <bdi>{money(limit)}</bdi>
          </dd>
        </div>
        <div>
          <dt>{copy("Boven je maximum")}</dt>
          <dd data-testid="above-limit" data-cents={difference}>
            <bdi>{money(difference)}</bdi>
          </dd>
        </div>
      </dl>
      <LocalLink
        className="brv-cta"
        data-testid="clear-maximum"
        href={link("/discover", { max: null })}
      >
        {copy("Alleen maximumprijs wissen")}
      </LocalLink>
    </div>
  );
}
