import { validWindow } from "../../../../../packages/markets/delivery-calendar.mjs";
import type { DemoOffer, DemoOrder } from "./demo-adapter";
import type { ServerOrder } from "./server-adapter";
import { soldIn } from "./product-listing";
import type { BuyerCountry } from "./buyer-discovery";

export type PurchaseLine = Pick<
  DemoOrder["lines"][number],
  "offerId" | "skuId" | "sellerId" | "packQuantity"
> & { productId?: string };
/** Never switch seller, SKU or pack, even if an alternative is cheaper today. */
export function currentPurchaseOffer(
  line: PurchaseLine,
  offers: readonly DemoOffer[],
  country: BuyerCountry,
) {
  return offers.find(
    (o) =>
      o.id === line.offerId &&
      o.sellerId === line.sellerId &&
      o.skuId === line.skuId &&
      o.packQuantity === line.packQuantity &&
      (!line.productId || line.productId === o.productId) &&
      o.availabilityExample > 0 &&
      soldIn(o, country),
  );
}

/** Explicit buyer-facing projection. Never serialize the raw order, sessions, address, service messages or provider references. */
export function orderSummary(order: DemoOrder | ServerOrder) {
  const server = "portions" in order;
  if (!server && !order.checkout) return null;
  if (server && order.shippingCents === null) return null;
  const totals = server ? order : order.checkout!;
  const refunds = server
    ? order.portions.flatMap((p) =>
        p.refund?.state === "confirmed"
          ? [
              {
                amountCents: p.refund.amountCents,
                itemsCents: p.refund.itemsCents,
                shippingCents: p.refund.shippingCents,
                seller:
                  order.lines.find((l) => l.sellerId === p.sellerId)?.sellerName ?? p.sellerId,
              },
            ]
          : [],
      )
    : [];
  const refundedCents = refunds.reduce((sum, r) => sum + r.amountCents, 0);
  const notices = server
    ? order.portions.flatMap((p) => (p.returnNotice ? [p.returnNotice] : []))
    : (order.returnNotices ?? []);
  const cancelled = server
    ? order.portions.every((p) => ["cancelled", "reservation_rejected"].includes(p.state))
    : !!order.cancelledAt;
  return {
    schema: "borvat.test-summary.v1",
    simulation: true,
    currency: "EUR",
    orderId: order.id,
    createdAt: order.createdAt,
    country: totals.country,
    cancelled,
    payment: server ? order.payment.status : "not_executed",
    lines: order.lines.map((line) => ({
      product: line.title,
      sku: line.skuId,
      variant: line.variant,
      shop: line.sellerName,
      packQuantity: line.packQuantity,
      unitPriceCents: line.unitPriceCents,
      quantity: line.quantity,
      totalCents: line.quantity * line.unitPriceCents,
      returnRequested:
        notices.find((n) => n.offerId === line.offerId && n.sellerId === line.sellerId)?.units ?? 0,
    })),
    subtotalCents: totals.subtotalCents,
    shippingMethod: totals.shippingMethod,
    shippingCents: totals.shippingCents ?? 0,
    ...(validWindow(
      order.deliveryWindow,
      totals.country,
      totals.shippingMethod,
      order.deliveryRate,
    ) && { estimate: { from: order.deliveryWindow.from, to: order.deliveryWindow.to } }),
    totalCents: order.totalCents,
    vatIncludedCents: server ? null : order.checkout!.vatIncludedCents,
    refunds,
    refundedCents,
    afterRefundCents: order.totalCents - refundedCents,
  };
}
export type PurchaseSummary = NonNullable<ReturnType<typeof orderSummary>>;
