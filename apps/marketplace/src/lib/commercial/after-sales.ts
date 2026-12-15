import { z } from "zod";
import type { DemoOrder } from "./demo-adapter";

/** A notice is evidence of a buyer request only. No goods, balance or refund changes here. */
export const noticeSchema = z.object({
  sellerId: z.string().trim().min(1).max(200),
  offerId: z.string().trim().min(1).max(200),
  units: z.number().int().min(1).max(100_000),
  requestedAt: z.iso.datetime(),
  seenAt: z.iso.datetime().optional(),
});
export type ReturnNotice = z.infer<typeof noticeSchema>;
export type ServiceLine = Pick<
  DemoOrder["lines"][number],
  "sellerId" | "sellerName" | "offerId" | "skuId" | "quantity" | "packQuantity" | "title"
>;
export const unitCount = (line: ServiceLine) => line.quantity * line.packQuantity;

export function validServiceState(order: DemoOrder) {
  const returns = order.returnNotices ?? [];
  if (
    order.cancelledAt &&
    (!order.checkout ||
      order.preparedSellerIds.length ||
      returns.length ||
      Date.parse(order.cancelledAt) < Date.parse(order.createdAt))
  )
    return false;
  if (!returns.length) return true;
  if (!order.checkout || new Set(returns.map((n) => n.sellerId)).size !== returns.length)
    return false;
  return returns.every((notice) => {
    const line = order.lines.find(
      (l) => l.offerId === notice.offerId && l.sellerId === notice.sellerId,
    );
    return (
      !!line &&
      order.preparedSellerIds.includes(notice.sellerId) &&
      Number.isSafeInteger(notice.units) &&
      notice.units > 0 &&
      notice.units <= unitCount(line) &&
      Date.parse(notice.requestedAt) >= Date.parse(order.createdAt) &&
      (!notice.seenAt || Date.parse(notice.seenAt) >= Date.parse(notice.requestedAt))
    );
  });
}

export function cancelBeforePreparation(order: DemoOrder, at: string): DemoOrder {
  if (order.cancelledAt) return order;
  if (!order.checkout || order.preparedSellerIds.length)
    throw Error("Annuleren is niet meer mogelijk. Controleer je bestelling.");
  return { ...order, cancelledAt: at };
}

export function requestReturn(
  order: DemoOrder,
  offerId: string,
  units: number,
  at: string,
): DemoOrder {
  const line = order.lines.find((l) => l.offerId === offerId);
  if (
    !line ||
    order.cancelledAt ||
    !order.checkout ||
    !order.preparedSellerIds.includes(line.sellerId)
  )
    throw Error("Controleer de status van deze bestelling.");
  if (!Number.isSafeInteger(units) || units < 1 || units > unitCount(line))
    throw Error("Kies een geleverd artikel en een geldig aantal.");
  const returns = order.returnNotices ?? [];
  const previous = returns.find((n) => n.sellerId === line.sellerId);
  if (previous) {
    if (previous.units === units && previous.offerId === offerId) return order;
    throw Error("Voor deze verkoper is al een retour aangemeld.");
  }
  return {
    ...order,
    returnNotices: [...returns, { sellerId: line.sellerId, offerId, units, requestedAt: at }],
  };
}

export function acknowledgeNotice(order: DemoOrder, sellerId: string, at: string): DemoOrder {
  const notice = order.returnNotices?.find((n) => n.sellerId === sellerId);
  if (!notice) throw Error("Controleer de status van deze bestelling.");
  if (notice.seenAt) return order;
  return {
    ...order,
    returnNotices: order.returnNotices!.map((n) => (n === notice ? { ...n, seenAt: at } : n)),
  };
}
