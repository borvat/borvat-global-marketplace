import { useState } from "react";
import type { ProductListing } from "../../../lib/commercial/product-listing";
import type { CollectionKey } from "../../../lib/commercial/catalog-locale";
import { useShopCopy, useShopMoney } from "./i18n";
import { categoryGuides, categoryLinks } from "./category-guides";
import { LocalLink } from "./local-link";
import { useShop, productLink } from "./shop-context";
import { ProductImage } from "./shop-parts";

export function CategoryIntro({
  category,
  rows,
}: {
  category: CollectionKey;
  rows: ProductListing[];
}) {
  const { link, route } = useShop(),
    copy = useShopCopy(),
    money = useShopMoney();
  const [expanded, setExpanded] = useState(false);
  const guide = categoryGuides[category];
  const [title, subtitle, intro, tip] = guide[route.language];
  const available = rows.filter((row) => row.offer.availabilityExample > 0);
  const primary = available.find((row) => row.product.id === guide.main);
  const secondary = available.find((row) => row.product.id !== guide.main);
  return (
    <>
      <div className="bv-guide-copy">
        <p>{intro}</p>
        <div id="bv-guide-hint" hidden={!expanded}>
          <p>{tip}</p>
        </div>
        <button
          type="button"
          className="bv-link"
          aria-expanded={expanded}
          aria-controls="bv-guide-hint"
          data-testid="expand-guide"
          onClick={() => setExpanded(!expanded)}
        >
          {copy(expanded ? "Lees minder" : "Lees meer")}
        </button>
      </div>
      {primary && (
        <LocalLink
          data-testid="category-highlight"
          className={"bv-guide is-" + guide.shade}
          href={productLink(link, primary.offer)}
        >
          <div className="bv-guide-head">
            <strong>{title}</strong>
            <span>{subtitle}</span>
          </div>
          <div className="bv-guide-photos">
            {secondary && (
              <div className="bv-guide-secondary">
                <ProductImage
                  seed={secondary.product.id}
                  sku={secondary.offer.skuId}
                  title=""
                  priority
                />
              </div>
            )}
            <div className="bv-guide-primary">
              <ProductImage
                seed={primary.product.id}
                sku={primary.offer.skuId}
                title={copy(primary.product.title)}
                priority
              />
            </div>
          </div>
          <div className="bv-guide-price">
            <span>{copy(categoryLinks[primary.product.id])}</span>
            <bdi>{money(primary.offer.priceCents)}</bdi>
          </div>
        </LocalLink>
      )}
      <nav className="bv-guide-links" aria-label={copy("Snel naar")}>
        <h2>{copy("Snel naar")}</h2>
        <div>
          {available.map((row) => (
            <LocalLink
              className="bv-chip"
              data-testid={"shortcut-" + row.product.id}
              key={row.product.id}
              href={productLink(link, row.offer)}
            >
              {copy(categoryLinks[row.product.id] ?? row.product.title)}
            </LocalLink>
          ))}
        </div>
      </nav>
    </>
  );
}
