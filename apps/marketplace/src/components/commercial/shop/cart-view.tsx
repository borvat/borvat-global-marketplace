import { BasketCheck } from "./basket-check";
import { LocalLink } from "./local-link";
import { useShopCopy, useShopMoney } from "./i18n";
import { useShopText } from "./i18n";
import { useState } from "react";
import { ShoppingBag, Trash2, ArrowRight } from "lucide-react";
import { PriceImpact } from "./price-impact";
import { cartLines, sellerGroups, priceImpact } from "../../../lib/commercial/basket";
import { deliveryProfile } from "../../../../../../packages/markets/delivery-rates.mjs";
import { useDeliveryClock } from "./delivery-date";
import { Arrival } from "./delivery-info";
import { orderTotals, rateForLines } from "../../../lib/commercial/shop-pricing";

import { useShop } from "./shop-context";
import { useInventorySnapshots } from "../../inventory/use-inventory";
import { applyInventorySnapshots } from "../../../lib/inventory/domain";
import { useBundleTiers } from "../../bundles/use-bundle-tiers";
import { ProductMedia, QuantityStepper, TotalsBlock, SellerCount } from "./shop-parts";
export function RestoringState() {
  const copy = useShopCopy();
  return (
    <p role="status" data-testid="restoring" className="py-10 text-center text-muted-foreground">
      {copy("Je gegevens worden geladen…")}{" "}
    </p>
  );
}

function unavailable(line: ReturnType<typeof cartLines>[number]) {
  return !line.product || line.offer?.state !== "published";
}

export function CartView() {
  const copy = useShopCopy();
  const formatEur = useShopMoney();
  const nl = useShopText();
  const { adapter, snapshot, link, navigate, route } = useShop();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clock = useDeliveryClock();
  const inventory = useInventorySnapshots(snapshot.cart.map((line) => line.offerId));
  const bundles = useBundleTiers(snapshot.cart.map((line) => line.offerId));
  if (!snapshot.restored) return <RestoringState />;
  const lines = cartLines(
    { ...snapshot, offers: applyInventorySnapshots(snapshot.offers, inventory) },
    route.country,
    null,
    bundles,
  );
  const change = (offerId: string, quantity: number) => {
    try {
      adapter.setQuantity(offerId, quantity);
      setErrors((e) => ({ ...e, [offerId]: "" }));
    } catch (cause) {
      setErrors((e) => ({
        ...e,
        [offerId]: cause instanceof Error ? cause.message : "Aanpassen niet gelukt.",
      }));
    }
  };
  if (!lines.length)
    return (
      <div
        data-testid="empty-cart"
        className="brv-shell flex flex-col items-center py-16 text-center"
      >
        <ShoppingBag aria-hidden className="h-12 w-12 text-muted-foreground" />
        <h1 tabIndex={-1} className="mt-4 text-[22px] font-bold">
          {nl.emptyCart}
        </h1>
        <p className="mt-2 max-w-sm text-[13.5px] text-muted-foreground">{nl.emptyCartHint}</p>
        <LocalLink
          href={link("/discover")}
          data-testid="empty-cart-continue"
          className="brv-cta mt-6 w-auto px-6"
        >
          {nl.backToShop}
        </LocalLink>
      </div>
    );

  const blocked = lines.some((l) => l.issue);
  const incomplete = lines.some(unavailable);
  const impact = snapshot.connectionError
    ? null
    : priceImpact(lines, route.country, snapshot.checkoutPolicy);
  const totals = orderTotals(lines, "standaard", route.country);
  const standard = deliveryProfile(rateForLines(lines, route.country)).standaard;
  const free = standard.freeFromCents;
  const count = lines.reduce((s, l) => s + l.quantity, 0);

  const groupList = sellerGroups(lines, route.country);
  const sellers = groupList.filter((group) => group.sellerId).length;
  const split = snapshot.checkoutPolicy === "separate" && groupList.length > 1;
  const separateShipping = groupList.reduce((sum, g) => sum + g.totals.shippingCents, 0);
  const savedShipping = separateShipping - totals.shippingCents;
  const groupedSum = groupList.reduce((sum, group) => sum + group.totals.subtotalCents, 0);

  return (
    <div className="bv-basket space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <h1 tabIndex={-1} className="text-[24px] font-black leading-tight">
          {nl.cart}{" "}
          <span className="text-[13px] font-normal text-muted-foreground">
            {count} {copy(count === 1 ? "artikel" : "artikelen")}
            {sellers > 0 && (
              <>
                {" "}
                · <SellerCount n={sellers} />
              </>
            )}
          </span>
        </h1>
      </header>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_350px]">
        <div className="space-y-4">
          {impact && <PriceImpact comparison={impact} />}
          <BasketCheck />
          {groupList.map((group) => (
            <section
              key={group.sellerId}
              data-testid={`cart-seller-${group.sellerId}`}
              className="overflow-hidden rounded-md border border-border bg-card"
            >
              {group.sellerId && (
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2">
                  <p className="text-[12.5px] text-muted-foreground">
                    {nl.soldBy} <b className="text-foreground">{copy(group.name)}</b>
                  </p>
                  {!group.blocked && <p className="text-[12px] text-success">{nl.deliveryShort}</p>}
                </header>
              )}
              <ul
                aria-label={
                  group.sellerId
                    ? copy("Artikelen") + " · " + copy(group.name)
                    : copy("Niet meer beschikbaar")
                }
              >
                {group.items.map((l, i) =>
                  unavailable(l) ? (
                    <li
                      key={l.offerId}
                      data-testid={`cart-line-${l.offerId}`}
                      className="space-y-2 border-b border-border p-4 text-sm last:border-b-0"
                    >
                      <strong>
                        {copy("Niet meer beschikbaar")} · {nl.quantity} {l.quantity}
                      </strong>
                      <p
                        role="alert"
                        data-testid={`cart-line-error-${l.offerId}`}
                        className="text-sm text-destructive"
                      >
                        {copy(errors[l.offerId] || l.issue)}
                      </p>
                      <button
                        type="button"
                        data-testid={`cart-remove-${l.offerId}`}
                        onClick={() => change(l.offerId, 0)}
                        className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline underline-offset-4"
                      >
                        <Trash2 aria-hidden size={16} />
                        {nl.remove}{" "}
                        <span className="sr-only">
                          {copy("artikel")} {i + 1}
                        </span>
                      </button>
                    </li>
                  ) : (
                    <li
                      key={l.offerId}
                      data-testid={`cart-line-${l.offerId}`}
                      className="bv-cart-line flex gap-3 border-b border-border p-3 last:border-b-0"
                    >
                      <div className="w-20 shrink-0">
                        <ProductMedia
                          seed={l.product?.id ?? l.offerId}
                          sku={l.offer?.skuId}
                          title={copy(l.product?.title ?? "")}
                          size="sm"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap justify-between gap-2">
                          <div className="min-w-0">
                            {l.product ? (
                              <LocalLink
                                href={link(`/product/${encodeURIComponent(l.product.id)}`, {
                                  offer: l.offerId,
                                  sku: l.offer?.skuId ?? null,
                                })}
                                className="brv-title-link"
                              >
                                {copy(l.product.title)}
                              </LocalLink>
                            ) : (
                              <span className="font-semibold">{copy("Onbekend artikel")}</span>
                            )}
                            <p className="mt-1 text-[12px] text-muted-foreground">
                              {l.offer?.variant &&
                                l.offer.variant !== "Voorbeeldvariant" &&
                                copy(l.offer.variant) + " · "}
                              {formatEur(l.unitPriceCents)} {nl.perPack(l.offer?.packQuantity ?? 1)}
                            </p>
                            {l.bundle?.tierMinQuantity != null && l.bundle.savingCents > 0 && (
                              <p
                                className="mt-1 text-[12px] font-semibold text-success"
                                data-testid={`cart-bundle-${l.offerId}`}
                              >
                                {copy("Staffelprijs vanaf")} {l.bundle.tierMinQuantity} ·{" "}
                                <s>{formatEur(l.baseUnitPriceCents)}</s> →{" "}
                                {formatEur(l.unitPriceCents)} · {copy("je bespaart")}{" "}
                                {formatEur(l.bundle.savingCents)}
                              </p>
                            )}
                            {l.bundle?.nextTier && !l.issue && (
                              <button
                                type="button"
                                className="bv-link mt-1 text-[12px]"
                                data-testid={`cart-bundle-next-${l.offerId}`}
                                onClick={() => change(l.offerId, l.bundle!.nextTier!.minQuantity)}
                              >
                                {copy("Voeg er")} {l.bundle.nextTier.addQuantity} {copy("toe voor")}{" "}
                                {formatEur(l.bundle.nextTier.unitPriceCents)}{" "}
                                {copy("per stuk vanaf")} {l.bundle.nextTier.minQuantity}
                              </button>
                            )}
                          </div>
                          <p
                            className="brv-num text-[15px] font-bold"
                            data-testid={`cart-line-total-${l.offerId}`}
                          >
                            {formatEur(l.lineTotal)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <QuantityStepper
                            id={`cart-qty-${l.offerId}`}
                            label={`${nl.quantity} · ${copy(l.product?.title ?? "")} · ${copy(l.offer?.variant ?? "")} · ${copy(l.offer?.sellerName ?? "")}`}
                            value={l.quantity}
                            max={Math.max(l.max, 1)}
                            disabled={
                              !l.offer ||
                              l.offer.state !== "published" ||
                              l.priceChanged ||
                              l.max < 1
                            }
                            onChange={(v) => change(l.offerId, v)}
                          />
                          <button
                            type="button"
                            data-testid={`cart-remove-${l.offerId}`}
                            onClick={() => change(l.offerId, 0)}
                            className="inline-flex items-center gap-1.5 rounded px-2 py-1.5 text-[12.5px] text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 aria-hidden className="h-4 w-4" /> {nl.remove}
                            <span className="sr-only">
                              {copy(l.product?.title ?? "")} · {copy(l.offer?.variant ?? "")} ·{" "}
                              {copy(l.offer?.sellerName ?? "")}
                            </span>
                          </button>
                        </div>
                        {l.priceChanged && l.previousCents !== undefined && l.max > 0 && (
                          <div className="flex items-center flex-wrap gap-3 text-sm">
                            <span>
                              <s>{formatEur(l.previousCents)}</s> · {formatEur(l.unitPriceCents)}
                            </span>
                            <button
                              className="bv-link"
                              type="button"
                              data-testid={"accept-price-" + l.offerId}
                              onClick={() => change(l.offerId, l.quantity)}
                            >
                              {copy("Nieuwe prijs bevestigen")}
                            </button>
                          </div>
                        )}
                        {(errors[l.offerId] || l.issue) && (
                          <p
                            role="alert"
                            data-testid={`cart-line-error-${l.offerId}`}
                            className="text-[12.5px] text-destructive"
                          >
                            {copy(errors[l.offerId] || l.issue)}
                          </p>
                        )}
                      </div>
                    </li>
                  ),
                )}
              </ul>
              {!group.items.some(unavailable) && (
                <footer className="flex items-center justify-between bg-surface px-3 py-2 text-[12.5px]">
                  <span className="text-muted-foreground">
                    {nl.subtotal} · {copy(group.name)}
                  </span>
                  <span
                    className="brv-num font-semibold"
                    data-testid={`cart-seller-subtotal-${group.sellerId}`}
                  >
                    {formatEur(group.totals.subtotalCents)}
                  </span>
                </footer>
              )}
              {!group.blocked && group.sellerId && (
                <p
                  className="px-3 py-2 text-[12.5px] text-muted-foreground"
                  data-testid={"cart-bundle-shipping-" + group.sellerId}
                >
                  {copy("Eén verzendtarief voor alle artikelen van deze verkoper samen.")}
                  {group.items.some((item) => (item.bundle?.savingCents ?? 0) > 0) && (
                    <>
                      {" "}
                      {copy("Staffelbesparing")}{" "}
                      <strong className="text-success">
                        {formatEur(
                          group.items.reduce(
                            (sum, item) => sum + (item.bundle?.savingCents ?? 0),
                            0,
                          ),
                        )}
                      </strong>
                    </>
                  )}
                </p>
              )}
              {!group.blocked && (
                <div className="bv-shop-delivery" data-testid={"cart-delivery-" + group.sellerId}>
                  <span>
                    {copy("Verwachte bezorging")} ·{" "}
                    <Arrival rate={rateForLines(group.items, route.country)} at={clock} />
                  </span>
                  <span>
                    {nl.standard} ·{" "}
                    <strong>
                      {group.totals.shippingCents ? formatEur(group.totals.shippingCents) : nl.free}
                    </strong>
                  </span>
                </div>
              )}
              {groupList.length > 1 && group.sellerId && (
                <div className="bv-group-action">
                  {!group.blocked && (
                    <small>
                      {copy("Standaard inclusief verzending")}{" "}
                      <bdi>{formatEur(group.totals.totalCents)}</bdi>
                    </small>
                  )}
                  <button
                    type="button"
                    className="brv-cta-quiet"
                    data-testid={"checkout-seller-" + group.sellerId}
                    disabled={group.blocked || !!snapshot.connectionError}
                    onClick={() => navigate(link("/afrekenen", { seller: group.sellerId }))}
                  >
                    {copy("Alleen deze winkel bestellen")}
                    <ArrowRight size={16} className="bv-forward" />
                  </button>
                </div>
              )}
            </section>
          ))}

          {groupList.length > 1 && (
            <p className="text-[12.5px] text-muted-foreground">
              {copy(
                split
                  ? "Reken in deze testwinkel per verkoper af."
                  : "Je kunt alles tegelijk bestellen of per winkel afrekenen.",
              )}{" "}
              {copy(
                "De overige artikelen blijven in je mandje. Verzendkosten gelden per bestelling.",
              )}
            </p>
          )}
        </div>

        <aside
          aria-label={nl.overview}
          className="space-y-3 rounded-md border border-border bg-card p-4 lg:sticky lg:top-4"
        >
          <h2 className="text-[16px] font-bold">{nl.overview}</h2>
          {split ? (
            <div data-testid="cart-separate" className="space-y-3 text-sm">
              <p>{copy("Reken in deze testwinkel per verkoper af.")}</p>
              {!blocked && (
                <>
                  <p className="flex justify-between gap-2">
                    {nl.standard} <bdi>{formatEur(separateShipping)}</bdi>
                  </p>
                  <p className="flex flex-wrap justify-between gap-2 border-t pt-3 font-bold">
                    {copy("Totaal bij apart bestellen")}{" "}
                    <bdi data-testid="cart-separate-total">
                      {formatEur(groupedSum + separateShipping)}
                    </bdi>
                  </p>
                </>
              )}
            </div>
          ) : (
            <>
              {!incomplete && <TotalsBlock lines={lines} method="standaard" prefix="cart" />}
              {!blocked && groupList.length > 1 && savedShipping > 0 && (
                <div
                  data-testid="cart-fee-comparison"
                  className="space-y-1 rounded-lg bg-emerald-50 p-3 text-[13px] text-emerald-950"
                >
                  <p>
                    {copy("Totaal bij apart bestellen")}{" "}
                    <bdi>{formatEur(groupedSum + separateShipping)}</bdi>
                  </p>
                  <p>
                    <strong>{formatEur(savedShipping)}</strong>{" "}
                    {copy("minder standaardverzendkosten bij samen bestellen.")}
                  </p>
                </div>
              )}
              {groupedSum !== totals.subtotalCents && (
                <p
                  role="alert"
                  className="text-[12px] text-destructive"
                  data-testid="cart-reconcile-warning"
                >
                  {copy("De artikelsom wijkt af van het ordertotaal.")}
                </p>
              )}
              {!incomplete && (
                <p
                  className="border-t border-border pt-3 text-[12.5px]"
                  data-testid="free-shipping-hint"
                >
                  {free === null
                    ? copy(
                        standard.priceCents === 0
                          ? "Standaardbezorging is inbegrepen."
                          : "Geen gratis drempel",
                      )
                    : totals.subtotalCents >= free
                      ? nl.freeShippingReached
                      : nl.freeShippingLeft(formatEur(free - totals.subtotalCents))}
                </p>
              )}
              <button
                type="button"
                data-testid="cart-checkout-button"
                className="brv-cta w-full"
                disabled={
                  blocked || groupedSum !== totals.subtotalCents || !!snapshot.connectionError
                }
                onClick={() => navigate(link("/afrekenen"))}
              >
                {nl.toCheckout} <ArrowRight aria-hidden className="h-4 w-4 bv-forward" />
              </button>
            </>
          )}
          {blocked && (
            <p className="text-[12.5px] text-destructive" data-testid="cart-blocked">
              {copy(
                incomplete
                  ? "We kunnen het totaal nog niet berekenen. Verwijder eerst de artikelen die niet meer beschikbaar zijn."
                  : "Los eerst de meldingen bij je artikelen op.",
              )}
            </p>
          )}
          <LocalLink
            href={link("/discover")}
            className="block text-center text-[12.5px] underline underline-offset-4"
          >
            {nl.backToShop}
          </LocalLink>
        </aside>
      </div>
    </div>
  );
}
