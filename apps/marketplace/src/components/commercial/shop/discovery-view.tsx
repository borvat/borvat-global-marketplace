import { ListNavigation } from "./list-editor";
import { LocalLink } from "./local-link";
import { useState, type FormEvent } from "react";
import {
  ChevronRight,
  Grid2X2,
  Heart,
  House,
  List,
  SearchX,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  orderedItems,
  spellingOptions,
  listProducts,
  type ProductQuery,
  type ProductListing,
} from "../../../lib/commercial/product-listing";
import { productDetails } from "../../../lib/commercial/demo-product-details";
import { MerchantIntro } from "./merchant";
import { CategoryIntro } from "./category-intro";
import { collectionKeys } from "../../../lib/commercial/catalog-locale";
import { cleanSearch, productLink, useShop } from "./shop-context";
import { useShopCopy, useShopText, useShopMoney } from "./i18n";
import { AvailabilityBadge, ProductCard, ProductImage, secondaryButton } from "./shop-parts";
import { GiftFinder, GiftAlternatives } from "./gift-finder";
import { giftChips } from "./gift-copy";
import { giftEstimates } from "../../../lib/commercial/gift-selection";
import { useDeliveryClock, formattedRange } from "./delivery-date";
import { MarketplaceHome } from "./home";
import { ShopDialog } from "./shop-header";

const PAGE_SIZE = 12;
function PriceFilter() {
  const { route, navigate, link } = useShop(),
    t = useShopText(),
    copy = useShopCopy();
  const [error, setError] = useState("");
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const a = String(data.get("min") ?? "").trim(),
      b = String(data.get("max") ?? "").trim();
    if ([a, b].some((v) => !/^\d{0,7}$/.test(v)))
      return setError(copy("Gebruik hele bedragen in euro."));
    if (a && b && Number(a) > Number(b))
      return setError(copy("De minimumprijs mag niet hoger zijn dan de maximumprijs."));
    setError("");
    navigate(link("/discover", { min: a || null, max: b || null }));
  }
  return (
    <form className="bv-price-form" onSubmit={apply}>
      <label>
        {t.min}
        <input
          name="min"
          type="text"
          inputMode="numeric"
          maxLength={7}
          data-testid="filter-price-min"
          defaultValue={route.minPrice ?? ""}
        />
      </label>
      <label>
        {t.max}
        <input
          name="max"
          type="text"
          inputMode="numeric"
          maxLength={7}
          data-testid="filter-price-max"
          defaultValue={route.maxPrice ?? ""}
        />
      </label>
      <button
        type="submit"
        className={secondaryButton}
        data-testid="filter-price-apply"
        aria-label={t.apply}
      >
        <ChevronRight size={20} className="bv-forward" />
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function Filters({ options }: { options: ProductQuery }) {
  const { catalog, route, navigate, link } = useShop(),
    t = useShopText(),
    copy = useShopCopy();
  const hits = listProducts(catalog, { ...options, category: "Alles" });
  const sellers = listProducts(catalog, { ...options, merchant: undefined });
  const shops = new Map(
    sellers.flatMap(({ offers }) => offers.map((o) => [o.sellerId, o.sellerName] as const)),
  );
  const categories = collectionKeys
    .map((key) => ({ key, count: hits.filter((row) => row.product.category === key).length }))
    .filter((c) => c.count || route.category === c.key);
  return (
    <div className="bv-facets">
      <details open>
        <summary>{t.category}</summary>
        <LocalLink
          className="bv-option"
          data-testid="filter-category-alles"
          aria-current={route.category === "Alles" ? "page" : undefined}
          href={link("/discover", { category: null })}
        >
          {t.all} ({hits.length})
        </LocalLink>
        {categories.map(({ key, count }) => (
          <LocalLink
            key={key}
            data-testid={"filter-category-" + key.toLowerCase()}
            className="bv-option"
            aria-current={route.category === key ? "page" : undefined}
            href={link("/discover", { category: key })}
          >
            {copy(key)} ({count})
          </LocalLink>
        ))}
      </details>
      {!route.gifts && (
        <>
          <details open>
            <summary>{t.price}</summary>
            <PriceFilter key={route.minPrice + "-" + route.maxPrice} />
          </details>
          <details open>
            <summary>{copy("Voorraad")}</summary>
            <label className="bv-option">
              <input
                type="checkbox"
                data-testid="filter-in-stock"
                checked={route.inStock}
                onChange={() => navigate(link("/discover", { stock: route.inStock ? null : "1" }))}
              />
              {t.inStock}
            </label>
          </details>
        </>
      )}
      {!!shops.size && (
        <details open>
          <summary>{t.soldBy}</summary>
          {Array.from(shops).map(([id, name]) => (
            <label key={id} className="bv-option">
              <input
                type="checkbox"
                checked={route.merchant === id}
                data-testid={"filter-merchant-" + id}
                onChange={() =>
                  navigate(link("/discover", { merchant: route.merchant === id ? null : id }))
                }
              />
              {copy(name)} (
              {sellers.filter((row) => row.offers.some((o) => o.sellerId === id)).length})
            </label>
          ))}
        </details>
      )}
    </div>
  );
}
function ActiveFilters({ hideMerchant }: { hideMerchant: boolean }) {
  const { catalog, route, link } = useShop(),
    t = useShopText(),
    copy = useShopCopy(),
    money = useShopMoney();
  const filters: [string, string][] = route.gift
    ? giftChips(route.gift, copy, money, (d) =>
        formattedRange({ from: d, to: d }, route.language, route.country, true),
      )
    : [];
  if (route.query) filters.push(["q", route.query]);
  if (route.category !== "Alles") filters.push(["category", copy(route.category)]);
  if (route.minPrice != null) filters.push(["min", t.min + " " + money(route.minPrice * 100)]);
  if (route.maxPrice != null) filters.push(["max", t.max + " " + money(route.maxPrice * 100)]);
  if (route.inStock) filters.push(["stock", t.inStock]);
  if (route.merchant && !hideMerchant)
    filters.push([
      "merchant",
      copy(catalog.offers.find((o) => o.sellerId === route.merchant)?.sellerName ?? t.soldBy),
    ]);
  if (!filters.length) return null;
  return (
    <div className="bv-chips" data-testid="active-filters" aria-label={copy("Actieve filters")}>
      {filters.map(([k, label]) => (
        <LocalLink
          key={k}
          className="bv-chip"
          data-testid="active-filter-chip"
          aria-label={copy("Verwijder filter") + " " + label}
          href={link("/discover", { [k]: null })}
        >
          {label}
          <X size={15} />
        </LocalLink>
      ))}
      <LocalLink
        className="bv-link"
        data-testid="clear-filters"
        href={link("/discover", {
          ...cleanSearch,
          view: route.saved ? "saved" : route.gifts ? "gifts" : null,
        })}
      >
        {t.clearFilters}
      </LocalLink>
    </div>
  );
}

export function LoadError() {
  const { retry } = useShop(),
    t = useShopText();
  return (
    <div className="bv-empty" role="alert" data-testid="catalog-error">
      <h1 tabIndex={-1}>{t.loadError}</h1>
      <button data-testid="catalog-retry" className={secondaryButton} onClick={retry}>
        {t.retry}
      </button>
    </div>
  );
}

function Compare({ items, close }: { items: ProductListing[]; close: () => void }) {
  const { link } = useShop(),
    copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText();
  const specs = items.map(({ product }) => new Map(productDetails(product.id).specs));
  const keys = Array.from(new Set(specs.flatMap((spec) => [...spec.keys()])));
  return (
    <ShopDialog title={copy("Artikelen vergelijken")} close={close} wide>
      <div
        className="bv-compare-scroll"
        tabIndex={0}
        role="region"
        aria-label={copy("Artikelen vergelijken")}
      >
        <table className="bv-compare">
          <thead>
            <tr>
              <th scope="col">{copy("Product")}</th>
              {items.map(({ product, offer }) => (
                <th key={product.id} scope="col">
                  <LocalLink href={productLink(link, offer)} onNavigate={close}>
                    <ProductImage seed={product.id} sku={offer.skuId} title="" />
                    {copy(product.title)}
                  </LocalLink>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{copy("Prijs")}</th>
              {items.map(({ offer }) => (
                <td key={offer.id}>
                  <bdi>{money(offer.priceCents)}</bdi>
                </td>
              ))}
            </tr>
            {items.every((row) => row.delivered) && (
              <tr>
                <th scope="row">{copy("Prijs met bezorging")}</th>
                {items.map(({ offer, delivered }) => (
                  <td key={offer.id}>
                    <bdi>{money(delivered!.totalCents)}</bdi>
                  </td>
                ))}
              </tr>
            )}
            <tr>
              <th scope="row">{t.variant}</th>
              {items.map(({ offer }) => (
                <td key={offer.id}>
                  {copy(offer.variant)} · {t.perPack(offer.packQuantity)}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">{t.soldBy}</th>
              {items.map(({ offer }) => (
                <td key={offer.id}>{copy(offer.sellerName)}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">{copy("Voorraad")}</th>
              {items.map(({ offer }) => (
                <td key={offer.id}>
                  <AvailabilityBadge available={offer.availabilityExample} />
                </td>
              ))}
            </tr>
            {keys.map((key) => (
              <tr key={key}>
                <th scope="row">{copy(key)}</th>
                {specs.map((spec, i) => (
                  <td key={items[i].product.id}>{copy(spec.get(key) ?? "–")}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ShopDialog>
  );
}

export function DiscoveryView() {
  const { catalog, load, route, link, navigate, preferences, showCampaign } = useShop(),
    t = useShopText(),
    copy = useShopCopy();
  const [mobile, setMobile] = useState(false),
    [selected, setSelected] = useState<string[]>([]),
    [comparing, setComparing] = useState(false);
  const at = useDeliveryClock(route.gifts);
  const loading =
    load.status === "loading" ||
    (route.saved && !preferences.ready) ||
    (!!route.gift?.until && at === null);
  if (load.status === "error") return <LoadError />;
  const isHome =
    route.path === "/" &&
    !route.query &&
    !route.merchant &&
    route.category === "Alles" &&
    !route.saved &&
    !route.gifts;
  if (isHome && showCampaign && !loading) return <MarketplaceHome />;
  if (loading)
    return (
      <div data-testid="catalog-loading" role="status" className="bv-loading">
        <p>{t.loading}</p>
        <div aria-hidden>
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} />
          ))}
        </div>
      </div>
    );
  const options: ProductQuery = {
    query: route.query,
    category: route.category,
    country: route.country,
    sort: route.sort,
    minCents: route.minPrice == null ? null : route.minPrice * 100,
    maxCents: route.maxPrice == null ? null : route.maxPrice * 100,
    inStockOnly: route.inStock,
    language: route.language,
    merchant: route.merchant,
    includeIds: route.saved ? new Set(preferences.saved) : undefined,
    delivered: route.gift
      ? giftEstimates(catalog.offers, route.country, route.gift, at)
      : undefined,
  };
  const rows = listProducts(catalog, options);
  const corrections = !rows.length && route.query ? spellingOptions(catalog, options) : [];
  const merchantRows =
    route.merchant && !route.gifts && !route.saved
      ? listProducts(catalog, {
          merchant: route.merchant,
          country: route.country,
          language: route.language,
          sort: "title",
          query: "",
          category: "Alles",
        })
      : [];
  const merchantName = merchantRows[0]?.offer.sellerName;
  const compareItems = orderedItems(rows, selected);
  const pages = Math.ceil(rows.length / PAGE_SIZE);
  const page = Math.min(route.page, Math.max(1, pages)),
    start = (page - 1) * PAGE_SIZE;
  const label = merchantName
    ? copy(merchantName)
    : route.query
      ? copy("Zoekresultaten voor") + " “" + route.query + "”"
      : copy(
          route.saved
            ? "Favorieten"
            : route.gifts
              ? "Cadeautips"
              : route.category === "Alles"
                ? "Alle producten"
                : route.category,
        );
  const savedEmpty = route.saved && !preferences.saved.length;
  const landing =
    showCampaign &&
    !route.gifts &&
    !route.saved &&
    !route.query &&
    !route.inStock &&
    !route.merchant &&
    route.minPrice === null &&
    route.maxPrice === null &&
    page === 1 &&
    rows.some((r) => r.offer.availabilityExample > 0)
      ? collectionKeys.find((key) => key === route.category)
      : undefined;
  const maxPageLinks = 7;
  const firstPage = Math.max(1, Math.min(pages - maxPageLinks + 1, page - 3));
  function toPage(next: number) {
    navigate(link("/discover", { page: next === 1 ? null : String(next) }));
    document.getElementById("listing-title")?.focus();
  }
  return (
    <div className={landing || merchantName ? "bv-listing bv-department" : "bv-listing"}>
      <nav className="bv-crumbs" aria-label={copy("Kruimelpad")}>
        <LocalLink href={link("/")} aria-label={copy("Home")} className="bv-home-icon">
          <House size={17} />
        </LocalLink>
        <ChevronRight className="bv-forward" size={14} />
        {landing && (
          <>
            <LocalLink href={link("/discover", cleanSearch)}>{copy("Alle categorieën")}</LocalLink>
            <ChevronRight className="bv-forward" size={14} />
          </>
        )}
        <span>{label}</span>
      </nav>
      {route.gift && (
        <GiftFinder key={JSON.stringify([route.gift, route.language])} filters={route.gift} />
      )}
      {route.saved && <ListNavigation />}
      <div className="bv-listing-layout">
        {!savedEmpty && (
          <aside aria-label={t.filters}>
            <Filters options={options} />
          </aside>
        )}
        <div className="bv-results">
          {route.gift ? null : merchantName ? (
            <MerchantIntro rows={merchantRows} name={label} />
          ) : (
            <h1 id="listing-title" tabIndex={-1}>
              {label}
            </h1>
          )}

          {landing ? (
            <CategoryIntro key={landing} category={landing} rows={rows} />
          ) : (
            <ActiveFilters hideMerchant={!!merchantName} />
          )}
          {!savedEmpty && (
            <div className="bv-sort">
              <p role="status" id="results-head" tabIndex={-1} data-testid="results-count">
                {t.results(rows.length)}
              </p>
              <button
                type="button"
                className="bv-filters-button"
                data-testid="mobile-filters-toggle"
                aria-haspopup="dialog"
                aria-expanded={mobile}
                onClick={() => setMobile(true)}
              >
                <SlidersHorizontal size={17} />
                {t.filters}
                <span className="bv-filter-count">{t.results(rows.length)}</span>
              </button>
              <label>
                <span>{t.sort}</span>
                <select
                  data-testid="sort-select"
                  aria-label={t.sort}
                  value={route.sort}
                  onChange={(event) =>
                    navigate(
                      link("/discover", {
                        sort: event.target.value === "title" ? null : event.target.value,
                      }),
                      true,
                    )
                  }
                >
                  <option value="title">{t.sortTitle}</option>
                  <option value="price">
                    {route.gifts ? copy("Totaal oplopend") : t.sortPrice}
                  </option>
                  <option value="price-desc">
                    {route.gifts ? copy("Totaal aflopend") : t.sortPriceDesc}
                  </option>
                </select>
              </label>
              <button
                type="button"
                className="bv-icon"
                data-testid="layout-toggle"
                aria-label={
                  copy("Weergave") + " · " + copy(route.layout === "grid" ? "Lijst" : "Rooster")
                }
                onClick={() =>
                  navigate(
                    link("/discover", { layout: route.layout === "grid" ? "list" : null }),
                    true,
                  )
                }
              >
                {route.layout === "grid" ? <List size={23} /> : <Grid2X2 size={21} />}
              </button>
            </div>
          )}
          {mobile && (
            <ShopDialog title={t.filters} close={() => setMobile(false)}>
              <Filters options={options} />
              <button className="brv-cta w-full" onClick={() => setMobile(false)}>
                {copy("Toon resultaten")} ({rows.length})
              </button>
            </ShopDialog>
          )}
          {rows.length ? (
            <ul
              aria-label={copy("Productresultaten")}
              className={
                "bv-results-grid bv-layout-" +
                route.layout +
                (route.gift && rows.length === 1 ? " bv-single-gift" : "")
              }
            >
              {rows.slice(start, start + PAGE_SIZE).map((item, i) => {
                const id = item.product.id,
                  checked = selected.includes(id);
                return (
                  <li key={id}>
                    <ProductCard item={item} priority={i < 3} />
                    <label className="bv-compare-option">
                      <input
                        type="checkbox"
                        checked={checked}
                        data-testid={"compare-" + id}
                        disabled={!checked && compareItems.length >= 3}
                        aria-label={copy("Vergelijken") + " · " + copy(item.product.title)}
                        onChange={() =>
                          setSelected([
                            ...compareItems.map((row) => row.product.id).filter((k) => k !== id),
                            ...(checked ? [] : [id]),
                          ])
                        }
                      />
                      {copy("Vergelijken")}
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="bv-empty" data-testid={savedEmpty ? "saved-empty" : "no-results"}>
              {savedEmpty ? <Heart /> : <SearchX />}
              <h2>
                {savedEmpty
                  ? copy("Je favorieten zijn nog leeg")
                  : route.gifts
                    ? copy("Geen cadeau binnen je selectie")
                    : t.noResults}
              </h2>
              {corrections.length > 0 && (
                <div className="bv-corrections">
                  <strong>{copy("Bedoel je misschien")}</strong>
                  {corrections.map((q, i) => (
                    <LocalLink
                      key={q}
                      className="bv-link"
                      data-testid={"spelling-option-" + i}
                      href={link("/discover", { q })}
                    >
                      <bdi>{q}</bdi>
                    </LocalLink>
                  ))}
                </div>
              )}
              {route.gifts ? (
                <GiftAlternatives options={options} at={at} />
              ) : (
                <>
                  <p>
                    {savedEmpty
                      ? copy("Tik op het hartje bij een product om het hier te bewaren.")
                      : t.noResultsHint}
                  </p>
                  <LocalLink
                    className={secondaryButton}
                    data-testid="no-results-clear"
                    href={link(
                      "/discover",
                      merchantName ? { ...cleanSearch, merchant: route.merchant } : cleanSearch,
                    )}
                  >
                    {savedEmpty ? t.backToShop : t.clearFilters}
                  </LocalLink>
                </>
              )}
            </div>
          )}
          {pages > 1 && (
            <nav aria-label={copy("Pagina")} className="bv-pages">
              <button
                aria-label={copy("Vorige")}
                disabled={page <= 1}
                onClick={() => toPage(page - 1)}
              >
                <ChevronRight size={18} className="bv-prev-icon" />
              </button>
              {Array.from({ length: Math.min(pages, maxPageLinks) }, (_, i) => i + firstPage).map(
                (n) => (
                  <button
                    key={n}
                    onClick={() => toPage(n)}
                    aria-current={page === n ? "page" : undefined}
                  >
                    {n}
                  </button>
                ),
              )}
              <button
                aria-label={copy("Volgende")}
                disabled={page >= pages}
                onClick={() => toPage(page + 1)}
              >
                <ChevronRight size={18} className="bv-forward" />
              </button>
            </nav>
          )}
          {!!compareItems.length && (
            <div className="bv-compare-tray">
              <button
                className="brv-cta"
                disabled={compareItems.length < 2}
                onClick={() => setComparing(true)}
                data-testid="compare-open"
              >
                {copy("Vergelijken")} ({compareItems.length}/3)
              </button>
              <button className="bv-icon" aria-label={t.remove} onClick={() => setSelected([])}>
                <X />
              </button>
            </div>
          )}
          {comparing && compareItems.length >= 2 && (
            <Compare items={compareItems} close={() => setComparing(false)} />
          )}
        </div>
      </div>
    </div>
  );
}
