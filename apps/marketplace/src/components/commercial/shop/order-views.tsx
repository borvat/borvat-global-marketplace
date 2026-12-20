import { BuyAgain, OrderTools } from "./order-tools";
import { useState } from "react";
import { initialOrders, localOrderPage } from "../../../lib/commercial/order-feed";
import { OrderFilters } from "./order-filters";
import { LocalLink } from "./local-link";
import { LegalGuaranteeNotice } from "../../legal-guarantee-notice";
import { useShopDate, usePaymentCopy, countryNames } from "./i18n";
import { useShopCopy, useShopMoney } from "./i18n";
import { useShopText } from "./i18n";
import { CheckCircle2, Package } from "lucide-react";
import { streetLine } from "../../../../../../packages/markets/index.mjs";
import type { DemoOrder } from "../../../lib/commercial/demo-adapter";
import { useShop } from "./shop-context";
import { RestoringState } from "./cart-view";
import { OrderSupport } from "./support";
import { caseForRole } from "../../../../../../packages/markets/support.mjs";
import { BuyerReviews } from "./product-reviews";
import { feedbackOptions } from "../../../lib/commercial/local-feedback";
import { TestOrderService } from "./order-service";
import { TestNotice, primaryButton, ProductMedia } from "./shop-parts";
const itemCount = (o: DemoOrder) => o.lines.reduce((s, l) => s + l.quantity, 0);
function OrderDetails({ order }: { order: DemoOrder }) {
  const copy = useShopCopy();
  const formatEur = useShopMoney();
  const c = order.checkout;
  const { snapshot, adapter } = useShop();
  const nl = useShopText(c?.country);
  const payments = usePaymentCopy();
  const status = order.cancelledAt
    ? "Testbestelling geannuleerd"
    : order.returnNotices?.length
      ? "Retour gemeld"
      : order.status === "voorbereid"
        ? "Klaar voor overdracht"
        : order.preparedSellerIds.length
          ? "In voorbereiding"
          : "Testorder ontvangen";
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <section
        aria-label={copy("Artikelen")}
        className="rounded-xl border border-border bg-card p-5"
      >
        <div className="bv-progress" data-testid="order-status">
          <CheckCircle2 size={18} />
          {copy(status)}
        </div>
        <h2 className="mb-3 text-lg font-bold">{copy("Artikelen")}</h2>
        <ul className="divide-y divide-border" data-testid="order-lines">
          {order.lines.map((l) => (
            <li key={l.offerId} className="bv-order-item">
              <ProductMedia
                seed={snapshot.offers.find((o) => o.id === l.offerId)?.productId ?? ""}
                sku={l.skuId}
                title=""
                size="sm"
              />
              <span className="min-w-0">
                <span className="font-medium">
                  {l.quantity} × {copy(l.title)}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {l.variant !== "Voorbeeldvariant" && copy(l.variant) + " · "}
                  {copy(l.sellerName)} · {formatEur(l.unitPriceCents)}{" "}
                  {nl.perPack(l.packQuantity)}{" "}
                </span>
                {order.checkout && <BuyAgain line={l} />}
              </span>
              <bdi className="font-semibold">{formatEur(l.unitPriceCents * l.quantity)}</bdi>
            </li>
          ))}
        </ul>
        <TestOrderService key={order.id} order={order} />
        {order.checkout && adapter.updateCase && (
          <OrderSupport
            key={"service-" + order.id}
            role="buyer"
            lines={order.lines}
            cases={(snapshot.cases ?? [])
              .filter((c) => c.orderId === order.id)
              .map((c) => caseForRole(c, "buyer"))
              .filter((c) => c !== null)}
            submit={(offerId, input) => adapter.updateCase!(order.id, offerId, "buyer", input)}
          />
        )}
        {adapter.writeFeedback && (
          <BuyerReviews
            key={"feedback-" + order.id}
            lines={order.lines}
            options={feedbackOptions(order, snapshot.feedback ?? [])}
            submit={(offerId, input) => adapter.writeFeedback!(order.id, offerId, input)}
          />
        )}
      </section>
      <aside className="space-y-4 rounded-xl border border-border bg-card p-5">
        <dl className="space-y-2 text-sm">
          {c && (
            <>
              <div className="flex justify-between">
                <dt>{nl.subtotal}</dt>
                <dd data-testid="order-subtotal">{formatEur(c.subtotalCents)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>
                  {nl.shipping} ({c.shippingMethod === "express" ? nl.express : nl.standard})
                </dt>
                <dd data-testid="order-shipping">
                  {c.shippingCents === 0 ? nl.free : formatEur(c.shippingCents)}
                </dd>
              </div>
            </>
          )}
          <div className="flex justify-between border-t border-border pt-3 text-base font-bold">
            <dt>{order.cancelledAt ? copy("Oorspronkelijk totaal") : nl.total}</dt>
            <dd data-testid="order-total">{formatEur(order.totalCents)}</dd>
          </div>
          {c && (
            <div className="flex justify-between text-xs text-muted-foreground">
              <dt>{nl.vatIncluded}</dt>
              <dd>{formatEur(c.vatIncludedCents)}</dd>
            </div>
          )}
        </dl>
        <p className="text-sm">
          <span className="font-semibold">{copy("Betaalmethode:")}</span>{" "}
          <span data-testid="order-payment">
            {order.payment === "disabled"
              ? copy("Geen betaling (demo-aanvraag)")
              : payments[order.payment][0]}
          </span>{" "}
          {copy("— niet uitgevoerd")}{" "}
        </p>
        {c && (
          <div className="text-sm" data-testid="order-address">
            <p className="font-semibold">{nl.deliveryTo}</p>
            <p>
              {c.firstName} {c.lastName}
            </p>
            <p>{streetLine(c)}</p>
            <p>
              {c.postalCode} {c.city}, {copy(countryNames[c.country])}
            </p>
            <p className="text-muted-foreground">{c.email}</p>
          </div>
        )}
      </aside>
    </div>
  );
}

export function ConfirmationView() {
  const dateFormat = useShopDate();
  const copy = useShopCopy();
  const nl = useShopText();
  const { snapshot, route, link } = useShop();
  if (!snapshot.restored) return <RestoringState />;
  const order = snapshot.orders.find((o) => o.id === route.orderId);
  if (!order)
    return (
      <div data-testid="order-not-found" className="space-y-3 py-10 text-center">
        <h1 tabIndex={-1} className="text-2xl font-bold">
          {nl.orderNotFound}
        </h1>
        <LocalLink href={link("/requests")}>{nl.orders}</LocalLink>
      </div>
    );
  return (
    <div className="space-y-6" data-testid="order-confirmation">
      <div className="flex items-start gap-4 rounded-xl border border-emerald-300 bg-emerald-50 p-5 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-50">
        <CheckCircle2 aria-hidden className="h-8 w-8 shrink-0 text-emerald-600" />
        <div>
          <h1 tabIndex={-1} className="text-2xl font-bold">
            {order.cancelledAt
              ? copy("Testbestelling geannuleerd")
              : order.checkout
                ? nl.confirmationTitle
                : copy("Demo-aanvraag")}
          </h1>
          <p className="mt-1">
            {nl.orderNumber}:{" "}
            <strong data-testid="order-id" className="font-mono">
              {order.id}
            </strong>
          </p>
          <p className="text-sm opacity-80">
            {copy("Geplaatst op")} {dateFormat.format(new Date(order.createdAt))}
          </p>
        </div>
      </div>
      <TestNotice testId="confirmation-test-notice" />
      <OrderDetails order={order} />
      <OrderTools order={order} />
      {order.checkout && (
        <LegalGuaranteeNotice country={order.checkout.country} language={route.language} />
      )}
      {snapshot.cart.length > 0 && (
        <LocalLink data-testid="remaining-cart" className="bv-link" href={link("/cart")}>
          {copy("Retour naar mandje")} ({snapshot.cart.reduce((n, line) => n + line.quantity, 0)})
        </LocalLink>
      )}
      <LocalLink
        href={link("/discover")}
        data-testid="confirmation-continue"
        className={primaryButton}
      >
        {nl.backToShop}
      </LocalLink>
    </div>
  );
}

export function OrdersView() {
  const dateFormat = useShopDate();
  const copy = useShopCopy();
  const formatEur = useShopMoney();
  const nl = useShopText();
  const { snapshot, link } = useShop();
  const [query, filter] = useState(initialOrders);
  if (!snapshot.restored) return <RestoringState />;
  const { orders, orderPage, attention } = localOrderPage(snapshot, query);
  return (
    <div className="space-y-6">
      <h1 tabIndex={-1} className="text-2xl font-bold sm:text-3xl">
        {nl.orders}
      </h1>
      <p className="text-sm text-muted-foreground">
        {copy("Alleen opgeslagen in deze browser. Er is niets betaald of verzonden.")}{" "}
      </p>
      {snapshot.orders.length > 0 && <OrderFilters value={orderPage} onChange={filter} />}
      {!snapshot.orders.length && (
        <div
          data-testid="orders-empty"
          className="flex flex-col items-center rounded-xl border border-dashed border-border p-10 text-center"
        >
          <Package aria-hidden className="h-10 w-10 text-muted-foreground" />
          <p className="mt-3">{nl.noOrders}</p>
          <LocalLink href={link("/discover")} className={`${primaryButton} mt-4`}>
            {nl.backToShop}
          </LocalLink>
        </div>
      )}
      <ul className="space-y-3">
        {orders.map((o) => (
          <li
            key={o.id}
            data-testid={`order-row-${o.id}`}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"
          >
            <div className="min-w-0 [overflow-wrap:anywhere]">
              {attention.has(o.id) && (
                <p className="font-bold text-primary">{copy("Actie nodig in gesprek")}</p>
              )}
              <LocalLink
                href={link(`/bestelling/${encodeURIComponent(o.id)}`)}
                className="font-mono font-semibold underline-offset-4 hover:underline"
              >
                {o.id}
              </LocalLink>
              <p className="text-sm text-muted-foreground">
                {dateFormat.format(new Date(o.createdAt))} · {itemCount(o)}{" "}
                {copy(itemCount(o) === 1 ? "artikel" : "artikelen")} ·{" "}
                {copy(
                  o.cancelledAt
                    ? "Testbestelling geannuleerd"
                    : o.returnNotices?.length
                      ? "Retour gemeld"
                      : o.checkout
                        ? "Testbestelling"
                        : "Demo-aanvraag",
                )}
              </p>
            </div>
            <p className="font-bold">
              {o.cancelledAt ? <s>{formatEur(o.totalCents)}</s> : formatEur(o.totalCents)}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
