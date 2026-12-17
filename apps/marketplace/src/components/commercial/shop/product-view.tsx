import { onePack } from "../../../lib/commercial/one-pack";
import { pairedItems } from "../../../lib/commercial/shopping-pairs";
import { SaveToList } from "./list-editor";
import { LocalLink } from "./local-link";
import { CONNECTED_TEST_COMMERCE } from "../../../lib/commercial/runtime-mode";
import { useState } from "react";
import {
  ArrowRight,
  Check,
  Compass,
  ChevronRight,
  House,
  Maximize2,
  ShoppingCart,
  Store,
} from "lucide-react";
import { productDetails, offerSpecs } from "../../../lib/commercial/demo-product-details";
import {
  chooseOffer,
  relatedItems,
  listProducts,
  type ProductListing,
} from "../../../lib/commercial/product-listing";
import { deliveryPrice } from "../../../../../../packages/markets/delivery-rates.mjs";
import { DeliveryInfo } from "./delivery-info";
import { maxOrderable } from "../../../lib/commercial/shop-pricing";
import { useShopCopy, useShopMoney, useShopText } from "./i18n";
import { GiftProduct } from "./gift-finder";
import { cleanSearch, productLink, useShop } from "./shop-context";
import {
  AvailabilityBadge,
  ProductImage,
  QuantityStepper,
  SaveButton,
  SellerCount,
} from "./shop-parts";
import { HistoryChoice } from "./preference-controls";
import { ProductReviews } from "./product-reviews";
import { ProductQuestion } from "./questions";
import { ProductInformation } from "./product-sheet";
import { ProductRail } from "./home";
import { inspiration, demoMedia } from "./demo-media";
import { LoadError } from "./discovery-view";
import { ShopDialog } from "./shop-header";
import { VipGenerateButton } from "../../reels/vip-generate-button";
import { TrustBadge } from "../../trust/trust-badge";

function Gallery({ id, title, sku }: { id: string; title: string; sku: string }) {
  const copy = useShopCopy(),
    [scene, setScene] = useState(false),
    [zoom, setZoom] = useState(false);
  const extra = inspiration(id);
  const picture =
    scene && extra ? (
      <img className="bv-scene" src={extra} alt={copy("Sfeerbeeld")} />
    ) : (
      <ProductImage seed={id} sku={sku} title={title} priority />
    );
  return (
    <div className="bv-gallery">
      <div className="bv-gallery-plate">
        {demoMedia(id) ? (
          <button
            type="button"
            className="bv-zoom-button"
            aria-label={copy("Bekijk de foto op groot formaat")}
            onClick={() => setZoom(true)}
          >
            {picture}
            <Maximize2 size={20} />
          </button>
        ) : (
          picture
        )}
        <SaveButton id={id} title={title} />
      </div>
      {extra && (
        <div className="bv-thumbs">
          <button
            type="button"
            aria-label={copy("Productfoto")}
            aria-pressed={!scene}
            onClick={() => setScene(false)}
          >
            <ProductImage seed={id} title="" sku={sku} />
          </button>
          <button
            type="button"
            aria-label={copy("Sfeerbeeld")}
            aria-pressed={scene}
            onClick={() => setScene(true)}
          >
            <img alt="" src={extra} />
          </button>
        </div>
      )}
      {demoMedia(id) && (
        <small>
          {copy(
            "De foto’s zijn gegenereerde sfeerbeelden. Kleuren en accessoires kunnen afwijken van de gekozen variant.",
          )}
        </small>
      )}
      {zoom && (
        <ShopDialog title={title} close={() => setZoom(false)} wide>
          <div className="bv-gallery-zoom">{picture}</div>
        </ShopDialog>
      )}
    </div>
  );
}

function OrderAction({ offer }: { offer: ProductListing["offer"] }) {
  const { adapter, snapshot, link } = useShop(),
    t = useShopText(),
    copy = useShopCopy();
  const inCart = snapshot.cart.find((line) => line.offerId === offer.id)?.quantity ?? 0;
  const remaining = maxOrderable(offer.availabilityExample) - inCart;
  const [qty, setQuantity] = useState(1),
    [added, setAdded] = useState(false),
    [error, setError] = useState("");
  function add() {
    setError("");
    setAdded(false);
    try {
      adapter.setQuantity(offer.id, inCart + qty);
      setAdded(true);
      setQuantity(1);
    } catch (e) {
      setError(copy(e instanceof Error ? e.message : "Toevoegen is niet gelukt."));
    }
  }
  return (
    <>
      {inCart > 0 && (
        <p data-testid="product-in-cart">
          {copy("Al")} {inCart} {copy("in je mandje")}{" "}
          {remaining < 1 && " · " + copy("maximum bereikt")}
        </p>
      )}
      <div className="bv-add">
        {offer.availabilityExample > 0 && (
          <QuantityStepper
            id="product-qty"
            label={t.quantity}
            value={qty}
            max={Math.max(1, remaining)}
            onChange={(v) => {
              setQuantity(v);
              setAdded(false);
            }}
            disabled={remaining < 1}
          />
        )}
        <button
          type="button"
          data-testid="add-to-cart-button"
          className="brv-cta"
          disabled={
            remaining < 1 || qty > remaining || !snapshot.restored || !!snapshot.connectionError
          }
          onClick={add}
        >
          <ShoppingCart aria-hidden size={21} />
          {offer.availabilityExample < 1 ? t.outOfStock : t.addToCart}
        </button>
      </div>
      {added && (
        <div className="bv-added" role="status" data-testid="add-to-cart-notice">
          <Check aria-hidden size={20} />
          <span>{t.added}</span>
          <LocalLink href={link("/cart")} className="bv-link" data-testid="notice-view-cart">
            {t.viewCart}
            <ArrowRight size={16} className="bv-forward" />
          </LocalLink>
        </div>
      )}
      {error && (
        <p role="alert" data-testid="add-to-cart-error" className="text-destructive">
          {error}
        </p>
      )}
      <DeliveryInfo offer={offer} quantity={qty} />
      <SaveToList key={offer.id} offer={offer} quantity={qty} />
    </>
  );
}

function Product({ row, items }: { row: ProductListing; items: ProductListing[] }) {
  const { link, route, navigate, snapshot } = useShop(),
    t = useShopText(),
    copy = useShopCopy(),
    money = useShopMoney();
  const { product, offers } = row,
    title = copy(product.title);
  const [pending, setPending] = useState<{ from: string; to: string } | null>(null);
  const routeKey = JSON.stringify([route.offerId, route.skuId]);
  if (pending && pending.from !== routeKey) setPending(null);
  const desired = pending?.from === routeKey ? pending.to : route.offerId;
  const { active, variants, options, changed } = chooseOffer(
    offers,
    pending?.from === routeKey ? null : route.skuId,
    desired,
  );
  const details = productDetails(product.id);
  const pairs =
    changed || snapshot.connectionError
      ? []
      : pairedItems(items, row, active, route.country, snapshot.checkoutPolicy ?? "combined");
  const specs = offerSpecs(product.id, active.skuId);
  function choose(next: typeof active) {
    if (next.id === active.id && !changed) return;
    setPending({ from: routeKey, to: next.id });
    navigate(productLink(link, next), true);
  }
  const delivered = (o: typeof active) =>
    o.priceCents + deliveryPrice("standaard", o.priceCents, o.rates?.[route.country]);
  const single = route.withDelivery ? onePack(active, route.country, null) : null;
  const prices = options.filter((o) => o.availabilityExample > 0).map(delivered);
  const lowest = prices.length && new Set(prices).size > 1 ? Math.min(...prices) : null;
  const variantName = (o: typeof active) =>
    (o.variant === "Voorbeeldvariant" ? "" : copy(o.variant) + " · ") + t.perPack(o.packQuantity);
  return (
    <article className="bv-detail">
      <nav className="bv-crumbs" aria-label={copy("Kruimelpad")}>
        <LocalLink className="bv-home-icon" aria-label={copy("Home")} href={link("/")}>
          <House size={17} />
        </LocalLink>
        <ChevronRight className="bv-forward" size={14} />
        <LocalLink href={link("/discover", { ...cleanSearch, category: product.category })}>
          {copy(product.category)}
        </LocalLink>
        <ChevronRight className="bv-forward" size={14} />
        <LocalLink
          href={link("/discover")}
          data-testid={route.studio ? "studio-back" : "back-results"}
        >
          {route.studio ? "BORVAT Studio" : copy("Terug naar resultaten")}
        </LocalLink>
      </nav>
      <h1 data-testid="product-title" tabIndex={-1}>
        {title}
      </h1>
      <div className="bv-detail-grid">
        <Gallery id={product.id} title={title} sku={active.skuId} />
        <div className="bv-buy">
          <div className="bv-product-price" data-testid="product-price">
            <bdi>{money(active.priceCents)}</bdi>
          </div>
          {single && (
            <p
              className="bv-cost-assurance"
              data-testid="single-total"
              data-cents={single.totalCents}
            >
              <span>{copy("Prijs inclusief standaardbezorging")}</span>
              <bdi>{money(single.totalCents)}</bdi>
              <small>
                {copy("Voor één losse bestelling")} · {copy("Bezorging")}{" "}
                {single.shippingCents ? <bdi>{money(single.shippingCents)}</bdi> : t.free}
              </small>
            </p>
          )}
          <p className="bv-subtle" data-testid="product-selected-variant">
            {CONNECTED_TEST_COMMERCE
              ? copy("Testcatalogus zonder btw") + " ·"
              : copy("Inclusief btw ·")}{" "}
            {variantName(active)}
          </p>
          {changed && (
            <p role="alert" data-testid="no-offer" className="bv-notice">
              {copy("De gekozen aanbieding is niet beschikbaar. Controleer het nieuwe aanbod.")}
            </p>
          )}
          {variants.length > 1 && (
            <label className="bv-variant">
              {t.variant}
              <select
                data-testid="buyer-sku-select"
                id="buyer-sku"
                value={active.skuId}
                onChange={(e) => choose(variants.find((o) => o.skuId === e.target.value)!)}
              >
                {variants.map((o) => (
                  <option key={o.skuId} value={o.skuId}>
                    {variantName(o)} · {money(o.priceCents)}
                    {o.sellerId !== active.sellerId ? " · " + copy(o.sellerName) : ""}
                    {o.availabilityExample < 1 ? " · " + t.outOfStock : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          {options.length > 1 && (
            <fieldset className="bv-offers">
              <legend>
                {copy("Kies een verkoper")} ·{" "}
                <SellerCount n={new Set(options.map((o) => o.sellerId)).size} />
              </legend>
              <p className="bv-offer-hint">
                {copy("Bij aankoop van één verpakking")} · {copy("Incl. standaardbezorging")}
              </p>
              {options.map((o) => (
                <label key={o.id} className={o.id === active.id ? "is-selected" : ""}>
                  <input
                    type="radio"
                    name="buyer-offer"
                    value={o.id}
                    data-testid={"offer-radio-" + o.id}
                    onChange={() => choose(o)}
                    checked={active.id === o.id}
                  />
                  <span>
                    {copy(o.sellerName)}
                    <small>
                      {o.availabilityExample > 0
                        ? copy("Voorraad") + " " + o.availabilityExample
                        : t.outOfStock}
                      {o.availabilityExample > 0 && delivered(o) === lowest && (
                        <strong className="bv-delivery-best">
                          {copy("Laagste totaal incl. bezorging")}
                        </strong>
                      )}
                    </small>
                  </span>
                  <span className="bv-delivery-price">
                    <bdi>{money(o.priceCents)}</bdi>
                    {o.availabilityExample > 0 && (
                      <small data-testid={"delivered-price-" + o.id} data-cents={delivered(o)}>
                        {t.total} <bdi>{money(delivered(o))}</bdi>
                      </small>
                    )}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {route.gift && <GiftProduct offer={active} filters={route.gift} />}
          <AvailabilityBadge available={active.availabilityExample} testId="product-stock" />
          <p className="bv-sold" data-testid="product-seller">
            <Store size={17} />
            {t.soldBy}
            <LocalLink
              className="bv-link"
              href={link("/discover", { ...cleanSearch, merchant: active.sellerId })}
            >
              {copy(active.sellerName)}
            </LocalLink>
          </p>
          <TrustBadge commerceSellerId={active.sellerId} />
          {changed ? (
            <button
              className="brv-cta"
              data-testid="confirm-alternative"
              type="button"
              onClick={() => choose(active)}
            >
              {copy("Kies deze aanbieding")}
            </button>
          ) : (
            <>
              <OrderAction key={active.id} offer={active} />
              <VipGenerateButton
                commerceSellerId={active.sellerId}
                product={{
                  id: product.id,
                  offerId: active.id,
                  skuId: active.skuId,
                  variantName: active.variant,
                  packQuantity: active.packQuantity,
                  offerState: active.state,
                  title: product.title,
                  imageUrl: demoMedia(product.id, active.skuId)?.src ?? inspiration(product.id),
                  priceCents: active.priceCents,
                  stock: active.availabilityExample,
                  isActive: active.state === "published",
                  highlights: [active.variant],
                  approvedClaims: [active.variant],
                }}
              />
            </>
          )}
          {!changed && active.availabilityExample > 0 && (
            <LocalLink
              className="bv-ask-compass"
              data-testid="offer-compass"
              href={link("/discover", { ...cleanSearch, view: "assistant", pick: active.id })}
            >
              <Compass size={19} aria-hidden />
              {copy("Vergelijk met je AI-assistent")}
            </LocalLink>
          )}
          {CONNECTED_TEST_COMMERCE && !changed && (
            <ProductQuestion
              key={JSON.stringify([
                route.country,
                active.id,
                active.sellerId,
                active.skuId,
                active.packQuantity,
              ])}
              offer={active}
              title={product.title}
            />
          )}
        </div>
        <section className="bv-specs">
          {details.description && (
            <>
              <h2>{copy("Over dit product")}</h2>
              <p data-testid="product-description">{copy(details.description)}</p>
            </>
          )}
          {!!specs.length && (
            <>
              <h2>{t.specs}</h2>
              <dl data-testid="product-specs">
                {specs.map(([k, v]) => (
                  <div key={k}>
                    <dt>{copy(k)}</dt>
                    <dd>{copy(v)}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          <ProductInformation productId={product.id} />
          <ProductReviews productId={product.id} />
        </section>
      </div>
      {pairs.length ? (
        <ProductRail
          title={copy("Wat past erbij?")}
          note={copy(
            "Eén verpakking van elk, inclusief standaardbezorging. Je winkelwagen telt hier niet mee.",
          )}
          items={pairs}
        />
      ) : (
        <ProductRail title={copy("Bekijk ook")} items={relatedItems(items, row)} />
      )}
      <HistoryChoice />
    </article>
  );
}

export function ProductView() {
  const { catalog, load, route, link } = useShop(),
    t = useShopText();
  if (load.status === "loading")
    return (
      <p role="status" data-testid="product-loading">
        {t.loading}
      </p>
    );
  if (load.status === "error") return <LoadError />;
  const items = listProducts(catalog, {
    country: route.country,
    category: "Alles",
    language: route.language,
    sort: "title",
    query: "",
  });
  const row = items.find((r) => r.product.id === route.productId);
  if (!row)
    return (
      <div className="bv-empty" data-testid="product-not-found">
        <h1 tabIndex={-1}>{t.notFoundProduct}</h1>
        <LocalLink href={link("/discover", cleanSearch)}>{t.backToShop}</LocalLink>
      </div>
    );
  return <Product key={row.product.id} row={row} items={items} />;
}
