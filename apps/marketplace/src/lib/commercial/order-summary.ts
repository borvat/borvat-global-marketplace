import { validWindow } from "../../../../../packages/markets/delivery-calendar.mjs";
import type { DemoOffer, DemoOrder } from "./demo-adapter";
import type { ServerOrder, SettledReturn } from "./server-adapter";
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

type ReceiptCredit = Omit<SettledReturn, "skuId" | "units"> & {
  seller: string;
  skuId?: string;
  units?: number;
};

/** Accounting alone is not proof of a provider transfer. Older test responses
 * expose a single simulator confirmation. Export only the fields listed here. */
export function confirmedReturns(order: ServerOrder) {
  return order.portions.flatMap<ReceiptCredit>((p) => {
    if (p.returnReview) return [];
    const seller = order.lines.find((l) => l.sellerId === p.sellerId)?.sellerName ?? p.sellerId;
    if (p.settledReturns)
      return p.settledReturns.map(
        ({ source, round, skuId, units, itemsCents, shippingCents, amountCents }) => ({
          seller,
          source,
          round,
          skuId,
          units,
          itemsCents,
          shippingCents,
          amountCents,
        }),
      );
    if (p.priorReturns?.length || p.refund?.state !== "confirmed") return [];
    return [
      {
        seller,
        source: "simulator" as const,
        round: 1,
        skuId: undefined,
        units: undefined,
        amountCents: p.refund.amountCents,
        itemsCents: p.refund.itemsCents,
        shippingCents: p.refund.shippingCents,
      },
    ];
  });
}

/** Explicit buyer-facing projection. Never serialize the raw order, sessions, address, service messages or provider references. */
export function orderSummary(order: DemoOrder | ServerOrder) {
  const server = "portions" in order;
  if (!server && !order.checkout) return null;
  if (server && (order.shippingCents === null || order.portions.some((p) => p.returnReview)))
    return null;
  const totals = server ? order : order.checkout!;
  const refunds = server ? confirmedReturns(order) : [];
  const late = server ? order.payment.expiredCharge : undefined;
  if (
    late &&
    (!server ||
      order.payment.status !== "cancelled" ||
      order.payment.mode !== "provider:simulated" ||
      !order.cancellationRequested ||
      order.portions.length !== 1 ||
      order.portions[0].state !== "cancelled" ||
      !["review", "confirmed"].includes(late.state) ||
      !Number.isSafeInteger(late.amountCents) ||
      late.amountCents < 1 ||
      late.amountCents !== order.totalCents ||
      refunds.length)
  )
    return null;
  const refundedCents = refunds.reduce(
    (sum, r) => sum + r.amountCents,
    late?.state === "confirmed" ? late.amountCents : 0,
  );
  if (refundedCents < 0 || !Number.isSafeInteger(refundedCents) || refundedCents > order.totalCents)
    return null;
  const recalled = new Map(
    (server ? (order.productNotices ?? []) : []).map((n) => [n.productId, n.createdAt]),
  );
  const notices = server
    ? order.portions.flatMap((p) => [
        ...(p.priorReturns ?? []).flatMap(({ notice }) => (notice ? [notice] : [])),
        ...(p.returnNotice ? [p.returnNotice] : []),
      ])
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
    ...(late && { expiredCharge: { amountCents: late.amountCents, state: late.state } }),
    lines: order.lines.map((line) => ({
      product: line.title,
      ...("productId" in line &&
        typeof line.productId === "string" &&
        recalled.has(line.productId) && { recalledAt: recalled.get(line.productId) }),
      sku: line.skuId,
      variant: line.variant,
      shop: line.sellerName,
      packQuantity: line.packQuantity,
      unitPriceCents: line.unitPriceCents,
      quantity: line.quantity,
      totalCents: line.quantity * line.unitPriceCents,
      returnRequested: notices.reduce(
        (n, notice) =>
          n +
          (notice.offerId === line.offerId && notice.sellerId === line.sellerId ? notice.units : 0),
        0,
      ),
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
