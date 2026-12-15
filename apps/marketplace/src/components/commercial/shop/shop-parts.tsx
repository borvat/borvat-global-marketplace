import { LocalLink } from "./local-link";
import { useState } from "react";
import { useShopText, useShopMoney, useShopCopy } from "./i18n";
import { Minus, Plus, ImageOff, FlaskConical, Heart } from "lucide-react";
import { orderTotals, type ShippingMethodId } from "../../../lib/commercial/shop-pricing";
import type { ProductListing } from "../../../lib/commercial/product-listing";
import type { BuyerCountry } from "../../../lib/commercial/buyer-discovery";
import { useShop, productLink } from "./shop-context";
import { formattedRange } from "./delivery-date";
import { ProductRating } from "./product-reviews";
import { demoMedia } from "./demo-media";

export function ProductImage({
  seed,
  title,
  priority = false,
  sku,
}: {
  seed: string;
  title: string;
  priority?: boolean;
  sku?: string;
}) {
  const photo = demoMedia(seed, sku),
    copy = useShopCopy();
  const [broken, setBroken] = useState("");
  const missing = !photo || broken === photo.src;
  return (
    <span className="bv-product-image">
      {missing ? (
        <span className="bv-placeholder">
          <ImageOff aria-hidden />
          {copy("Geen productfoto")}
        </span>
      ) : (
        <img
          alt={title}
          src={photo.src}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          onError={() => setBroken(photo.src)}
          style={
            photo.sheet > 1
              ? {
                  width: photo.sheet * 100 + "%",
                  height: photo.sheet * 100 + "%",
                  left: -photo.x * 100 + "%",
                  top: -photo.y * 100 + "%",
                }
              : undefined
          }
        />
      )}
    </span>
  );
}
export function ProductMedia({
  seed,
  title,
  priority,
  size = "md",
  sku,
}: {
  sku?: string;
  seed: string;
  title: string;
  priority?: boolean;
  size?: "sm" | "md" | "lg";
}) {
  return (
    <figure className={"bv-photo bv-photo-" + size}>
      <ProductImage seed={seed} sku={sku} title={title} priority={priority} />
    </figure>
  );
}
export function SaveButton({ id, title }: { id: string; title: string }) {
  const { preferences } = useShop(),
    copy = useShopCopy();
  const saved = preferences.saved.includes(id);
  const label = copy(saved ? "Verwijder uit favorieten" : "Bewaren") + " · " + title;
  return (
    <button
      type="button"
      className="bv-save bv-icon"
      data-testid={"save-" + id}
      aria-pressed={saved}
      aria-label={label}
      title={label}
      disabled={!preferences.ready}
      onClick={() => preferences.toggleSaved(id)}
    >
      <Heart size={21} fill={saved ? "currentColor" : "none"} />
    </button>
  );
}
export function SellerCount({ n }: { n: number }) {
  const copy = useShopCopy(),
    { route } = useShop();
  if (route.language === "ar" && n === 2) return <>بائعان</>;
  return (
    <>
      {n} {copy(n === 1 ? "verkoper" : "verkopers")}
    </>
  );
}

export function ProductCard({
  item,
  priority = false,
}: {
  item: ProductListing;
  priority?: boolean;
}) {
  const { link, route } = useShop(),
    t = useShopText(),
    copy = useShopCopy(),
    money = useShopMoney();
  const { offer, product, priceRange, sellers, delivered } = item;
  const mode = route.gift ? "gift-" : "delivered-";
  const href = productLink(link, offer),
    title = copy(product.title);
  return (
    <article className="bv-card" data-testid="discovery-product">
      <div className="bv-card-photo">
        <LocalLink href={href} tabIndex={-1} aria-label={title} className="bv-plate">
          <ProductImage seed={product.id} sku={offer.skuId} title={title} priority={priority} />
        </LocalLink>
        <SaveButton id={product.id} title={title} />
      </div>
      <div className="bv-card-body">
        {item.pair && <span className="bv-pair-why">{copy(item.pair.reason)}</span>}
        <LocalLink
          className="bv-card-title"
          href={href}
          data-testid={"product-link-" + product.id}
          title={title}
        >
          {title}
        </LocalLink>
        <ProductRating productId={product.id} />
        <div className="bv-card-price">
          {priceRange && <small>{t.from}</small>}
          {delivered ? (
            <bdi data-testid={mode + "total-" + product.id} data-cents={delivered.totalCents}>
              {route.withDelivery && (
                <span className="sr-only">{copy("Prijs met bezorging")} </span>
              )}
              {money(delivered.totalCents)}
            </bdi>
          ) : (
            <bdi>{money(offer.priceCents)}</bdi>
          )}
        </div>
        {delivered && (
          <div
            className="bv-gift-cost"
            data-testid={mode + "cost-" + product.id}
            data-price={offer.priceCents}
            data-shipping={delivered.shippingCents}
          >
            <div>
              <p>
                {copy("Product")} <bdi>{money(offer.priceCents)}</bdi>
              </p>
              <p>
                {copy("Bezorging")}{" "}
                {delivered.shippingCents ? <bdi>{money(delivered.shippingCents)}</bdi> : t.free}
              </p>
            </div>
            {delivered.arrival && (
              <span data-testid={mode + "date-" + product.id} data-to={delivered.arrival.to}>
                {copy("Verwacht")}{" "}
                <bdi>{formattedRange(delivered.arrival, route.language, route.country)}</bdi>
              </span>
            )}
          </div>
        )}
        <AvailabilityBadge available={offer.availabilityExample} />
        <div className="bv-card-seller" data-testid={"card-seller-" + product.id}>
          {sellers > 1 && !delivered && !item.pair ? (
            <LocalLink className="bv-link" href={href}>
              <SellerCount n={sellers} />
            </LocalLink>
          ) : (
            <>
              <span>{t.soldBy}</span> <bdi>{copy(offer.sellerName)}</bdi>
            </>
          )}
        </div>
        {item.variants > 1 && offer.variant !== "Voorbeeldvariant" && (
          <small>{copy(offer.variant)}</small>
        )}
        {item.pair && (
          <div
            data-testid={"pair-" + product.id}
            className="bv-pair-cost"
            data-offer={offer.id}
            data-total={item.pair.totalCents}
            data-shipping={item.pair.shippingCents}
            data-orders={item.pair.orders}
          >
            <span>{copy("Totaal voor beide")}</span>
            <strong>
              <bdi>{money(item.pair.totalCents)}</bdi>
            </strong>
            <span>
              {copy("Bezorging")}{" "}
              <bdi>{item.pair.shippingCents ? money(item.pair.shippingCents) : t.free}</bdi>
            </span>
            <span>
              {copy(
                item.pair.orders === 2
                  ? "Twee aparte bestellingen"
                  : item.pair.sellers === 2
                    ? "Twee verkopers"
                    : "Eén verkoper",
              )}
            </span>
          </div>
        )}
      </div>
    </article>
  );
}

export function AvailabilityBadge({ available, testId }: { available: number; testId?: string }) {
  const nl = useShopText();
  const [label, tone] =
    available < 1
      ? [nl.outOfStock, "text-destructive"]
      : available <= 3
        ? [nl.lowStock(available), "text-amber-800"]
        : [nl.inStockLabel, "text-success"];
  return (
    <p data-testid={testId} className={`text-[13px] font-semibold ${tone}`}>
      {label}
    </p>
  );
}

export function QuantityStepper({
  id,
  value,
  max,
  onChange,
  label,
  disabled,
}: {
  id: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
  disabled?: boolean;
}) {
  const nl = useShopText();
  const btn =
    "flex h-11 w-10 items-center justify-center border border-border bg-white hover:border-ink disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="flex items-center" role="group" aria-label={label}>
      <button
        type="button"
        className={`${btn} rounded-s-lg`}
        aria-label={`${nl.decrease} · ${label}`}
        data-testid={`${id}-decrease`}
        disabled={disabled || value <= 1}
        onClick={() => onChange(value - 1)}
      >
        <Minus aria-hidden className="h-4 w-4" />
      </button>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        data-testid={id}
        type="number"
        inputMode="numeric"
        min={1}
        max={Math.max(1, max)}
        disabled={disabled}
        value={value}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isInteger(next) && next >= 1 && next <= max) onChange(next);
        }}
        className="brv-num h-11 w-12 border-y border-border bg-white text-center text-sm [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button
        type="button"
        className={`${btn} rounded-e-lg`}
        aria-label={`${nl.increase} · ${label}`}
        data-testid={`${id}-increase`}
        disabled={disabled || value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus aria-hidden className="h-4 w-4" />
      </button>
    </div>
  );
}

export function TestNotice({ testId = "test-notice" }: { testId?: string }) {
  const nl = useShopText();
  return (
    <div role="note" data-testid={testId} className="bv-notice">
      <FlaskConical aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
      <p>{nl.testNotice}</p>
    </div>
  );
}

export function TotalsBlock({
  lines,
  method,
  prefix,
  country,
}: {
  lines: { unitPriceCents: number; quantity: number }[];
  method: ShippingMethodId;
  prefix: string;
  country?: BuyerCountry;
}) {
  const { route } = useShop();
  const destination = country ?? route.country;
  const nl = useShopText(destination);
  const formatEur = useShopMoney();
  const t = orderTotals(lines, method, destination);
  return (
    <dl className="brv-num space-y-2 text-[13px]">
      <div className="flex justify-between">
        <dt className="text-muted-foreground">{nl.subtotal}</dt>
        <dd data-testid={`${prefix}-subtotal`}>{formatEur(t.subtotalCents)}</dd>
      </div>
      <div className="flex justify-between">
        <dt className="text-muted-foreground">
          {nl.shipping} ({method === "express" ? nl.express : nl.standard})
        </dt>
        <dd
          data-testid={`${prefix}-shipping`}
          className={t.shippingCents === 0 ? "text-success" : ""}
        >
          {t.shippingCents === 0 ? nl.free : formatEur(t.shippingCents)}
        </dd>
      </div>
      <div className="flex items-baseline justify-between border-t border-border pt-2.5 text-[16px] font-bold">
        <dt>{nl.total}</dt>
        <dd data-testid={`${prefix}-total`}>{formatEur(t.totalCents)}</dd>
      </div>
      <div className="flex justify-between text-[11.5px] text-muted-foreground">
        <dt>{nl.vatIncluded}</dt>
        <dd>{formatEur(t.vatIncludedCents)}</dd>
      </div>
    </dl>
  );
}

export const primaryButton = "brv-cta w-full";
export const secondaryButton = "brv-cta-quiet";
