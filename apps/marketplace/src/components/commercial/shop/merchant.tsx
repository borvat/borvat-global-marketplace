import { Search, Store, MapPin, ArrowRight } from "lucide-react";
import type { ProductListing } from "../../../lib/commercial/product-listing";
import { collectionKeys } from "../../../lib/commercial/catalog-locale";
import { useShop, cleanSearch } from "./shop-context";
import { countryNames, useShopCopy, useShopText } from "./i18n";
import { demoMedia } from "./demo-media";
import { ProductImage } from "./shop-parts";
import { LocalLink } from "./local-link";

/** Derive the shop exclusively from public offers for this destination.
 * Company records, operator decisions and individual orders stay private. */
export function MerchantIntro({ rows, name }: { rows: ProductListing[]; name: string }) {
  const { route, navigate, link } = useShop();
  const copy = useShopCopy(),
    t = useShopText();
  const categories = new Set(rows.map(({ product }) => product.category));
  const seen = new Set<string>();
  const choices = rows
    .filter(({ product, offer }) => {
      if (
        offer.availabilityExample < 1 ||
        !demoMedia(product.id, offer.skuId) ||
        seen.has(product.category)
      )
        return false;
      seen.add(product.category);
      return true;
    })
    .slice(0, 3);
  const root = { ...cleanSearch, merchant: route.merchant };
  const label = copy("Zoek in deze winkel");
  const filtered =
    route.category !== "Alles" ||
    route.query ||
    route.maxPrice !== null ||
    route.minPrice !== null ||
    route.inStock;
  return (
    <section className="bv-merchant" data-testid="merchant-store">
      <div className="bv-merchant-head">
        <div>
          <p>
            <Store size={17} aria-hidden />
            {copy("Winkel op BORVAT")}
          </p>
          <h1 id="listing-title" tabIndex={-1}>
            <bdi>{name}</bdi>
          </h1>
          <div className="bv-merchant-country">
            <MapPin size={15} aria-hidden />
            {copy("Bestemming")} <strong>{copy(countryNames[route.country])}</strong>
          </div>
        </div>
        {!!choices.length && (
          <div className="bv-merchant-photos" aria-hidden>
            {choices.map(({ product, offer }) => (
              <div key={product.id}>
                <ProductImage seed={product.id} sku={offer.skuId} priority title="" />
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="bv-merchant-tools">
        <form
          role="search"
          aria-label={label}
          key={route.merchant + "-" + route.query}
          onSubmit={(event) => {
            event.preventDefault();
            const query = String(new FormData(event.currentTarget).get("query") ?? "").trim();
            navigate(link("/discover", { ...root, q: query || null }));
          }}
        >
          <input
            data-testid="merchant-query"
            type="search"
            name="query"
            maxLength={200}
            defaultValue={route.query}
            placeholder={label}
            aria-label={label}
          />
          <button data-testid="merchant-search" type="submit" aria-label={t.searchButton}>
            <Search size={19} />
          </button>
        </form>
        <LocalLink
          className="bv-link"
          data-testid="merchant-exit"
          href={link("/discover", { merchant: null })}
        >
          {copy("Alle verkopers")} <ArrowRight size={16} className="bv-forward" />
        </LocalLink>
      </div>
      {!filtered ? (
        <nav className="bv-merchant-nav" aria-label={copy("Winkelcategorieën")}>
          {collectionKeys
            .filter((key) => categories.has(key))
            .map((key) => (
              <LocalLink
                className="bv-chip"
                data-testid={"merchant-dept-" + key}
                key={key}
                href={link("/discover", { ...root, category: key })}
              >
                {copy(key)}
              </LocalLink>
            ))}
        </nav>
      ) : (
        <LocalLink data-testid="merchant-clear" className="bv-link" href={link("/discover", root)}>
          {copy("Hele winkel bekijken")}
        </LocalLink>
      )}
    </section>
  );
}
