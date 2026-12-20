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
function confirmedPortionReturns(
  order: ServerOrder,
  p: ServerOrder["portions"][number],
): ReceiptCredit[] {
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
      source: "simulator",
      round: 1,
      skuId: undefined,
      units: undefined,
      amountCents: p.refund.amountCents,
      itemsCents: p.refund.itemsCents,
      shippingCents: p.refund.shippingCents,
    },
  ];
}

/** One consistency check for the displayed and exported order. A withheld
 * refund is not zero and must not be presented as confirmed. */
export function verifiedReturns(order: ServerOrder) {
  if (
    !Array.isArray(order.lines) ||
    !order.lines.length ||
    !Array.isArray(order.portions) ||
    order.portions.some((p) => !p || p.returnReview)
  )
    return null;
  const valid: ReceiptCredit[] = [];
  const nonNegative = (n: number) => Number.isSafeInteger(n) && n >= 0;
  const positive = (n: number) => nonNegative(n) && n > 0;
  const budgets = new Map<string, Map<string, { units: number; cents: number }>>();
  const offers = new Set<string>();
  let subtotal = 0;
  for (const line of order.lines) {
    if (
      !line ||
      !line.sellerId ||
      !line.skuId ||
      !line.offerId ||
      offers.has(line.offerId) ||
      !positive(line.packQuantity) ||
      !positive(line.quantity) ||
      !positive(line.unitPriceCents)
    )
      return null;
    offers.add(line.offerId);
    const shop = budgets.get(line.sellerId) ?? new Map<string, { units: number; cents: number }>();
    const row = shop.get(line.skuId) ?? { units: 0, cents: 0 };
    row.units += line.quantity * line.packQuantity;
    row.cents += line.quantity * line.unitPriceCents;
    subtotal += line.quantity * line.unitPriceCents;
    if (!positive(row.units) || !positive(subtotal)) return null;
    shop.set(line.skuId, row);
    budgets.set(line.sellerId, shop);
  }
  if (
    order.currency !== "EUR" ||
    !positive(order.totalCents) ||
    order.subtotalCents !== subtotal ||
    (order.shippingCents !== null && !nonNegative(order.shippingCents)) ||
    subtotal + (order.shippingCents ?? 0) !== order.totalCents
  )
    return null;
  let shippingRefund = 0;
  for (const portion of order.portions) {
    const shop = budgets.get(portion.sellerId);
    if (
      !shop ||
      (portion.settledReturns !== undefined &&
        (!Array.isArray(portion.settledReturns) ||
          portion.settledReturns.some((r) => !r || !r.skuId || !positive(r.units))))
    )
      return null;
    budgets.delete(portion.sellerId);
    // A round belongs to one seller's portion, not a seller's display name
    // or the complete order. Do not repair a disputed value by guessing.
    const rounds = new Set<number>();
    for (const credit of confirmedPortionReturns(order, portion)) {
      if (
        !Number.isSafeInteger(credit.round) ||
        credit.round < 1 ||
        rounds.has(credit.round) ||
        !nonNegative(credit.itemsCents) ||
        !nonNegative(credit.shippingCents) ||
        !["accounting", "simulator"].includes(credit.source) ||
        !nonNegative(credit.amountCents) ||
        credit.itemsCents + credit.shippingCents !== credit.amountCents
      )
        return null;
      shippingRefund += credit.shippingCents;
      if (order.shippingCents !== null && shippingRefund > order.shippingCents) return null;
      if (credit.skuId !== undefined && credit.units !== undefined) {
        const row = shop.get(credit.skuId);
        if (!row || row.units < credit.units || row.cents < credit.itemsCents) return null;
        row.units -= credit.units;
        row.cents -= credit.itemsCents;
      } else if (
        credit.itemsCents > Array.from(shop.values()).reduce((sum, r) => sum + r.cents, 0)
      ) {
        // A legacy confirmed refund without SKU detail can only be checked against its own shop.
        return null;
      }
      rounds.add(credit.round);
      valid.push(credit);
    }
  }
  if (budgets.size !== 0) return null;
  const refunded = valid.reduce((sum, credit) => sum + credit.amountCents, 0);
  // A seller-only response contains a merchandise subtotal, not the paid
  // order total. Never compare a shipping refund with that subtotal.
  if (
    !Number.isSafeInteger(refunded) ||
    (order.shippingCents !== null && refunded > order.totalCents)
  )
    return null;
  return valid;
}

/** Explicit buyer-facing projection. Never serialize the raw order, sessions, address, service messages or provider references. */
export function orderSummary(order: DemoOrder | ServerOrder) {
  const server = "portions" in order;
  if (!server && !order.checkout) return null;
  if (server && order.shippingCents === null) return null;
  const totals = server ? order : order.checkout!;
  const refunds = server ? verifiedReturns(order) : [];
  if (refunds === null) return null;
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
