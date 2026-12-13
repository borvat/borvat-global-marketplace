import { z } from "zod";
import { LANGUAGES } from "../../../../../packages/markets/index.mjs";
import {
  feedbackContent,
  moderateFeedback,
  reasons,
  type Decision,
  type FeedbackOptions,
  type Review,
  type ReviewInput,
  type ReviewStatus,
} from "../../../../../packages/markets/reviews.mjs";
import type { DemoOrder, DemoSnapshot, DemoOffer } from "./demo-adapter";

export function feedbackOptions(order: DemoOrder, reviews: Review[]): FeedbackOptions {
  const submitted = reviews.filter((r) => r.orderId === order.id);
  const eligible =
    order.checkout && !order.cancelledAt
      ? order.lines
          .filter(
            (line) =>
              order.preparedSellerIds.includes(line.sellerId) &&
              !submitted.some((r) => r.offerId === line.offerId),
          )
          .map((line) => line.offerId)
      : [];
  return { submitted, eligible };
}
export function localFeedback(
  snapshot: DemoSnapshot,
  orderId: string,
  offerId: string,
  input: ReviewInput,
  at: string,
): Review[] {
  const order = snapshot.orders.find((o) => o.id === orderId);
  const line = order?.lines.find((l) => l.offerId === offerId);
  const product = snapshot.offers.find(
    (o) => o.id === offerId && o.sellerId === line?.sellerId && o.skuId === line?.skuId,
  );
  const reviews = snapshot.feedback ?? [];
  const content = feedbackContent(input);
  if (!content)
    throw new Error("Geef een score en schrijf 10 tot 500 tekens zonder contactgegevens of links.");
  if (!order || !line || !product || !feedbackOptions(order, reviews).eligible.includes(offerId))
    throw new Error("Dit artikel kan nu niet worden beoordeeld.");
  const entry: Review = {
    ...content,
    id: orderId + "--" + offerId,
    orderId,
    offerId,
    productId: product.productId,
    title: line.title,
    status: "pending",
    submittedAt: at,
    reason: null,
  };
  return [entry, ...reviews];
}
export function decideFeedback(
  reviews: Review[],
  id: string,
  status: ReviewStatus,
  decision: Decision,
  at: string,
) {
  const row = reviews.find((r) => r.id === id);
  const next = moderateFeedback(status, decision);
  if (!row || row.status !== status || !next)
    throw new Error("Controleer de actuele status van deze review.");
  return reviews.map((r) => (r.id === id ? { ...row, ...next, decidedAt: at } : r));
}
const saved = z.object({
  id: z.string().max(340),
  orderId: z.string().max(160),
  offerId: z.string().max(160),
  productId: z.string().max(160),
  title: z.string().max(500),
  stars: z.number().int().min(1).max(5),
  comment: z.string().max(500),
  language: z.enum(LANGUAGES),
  status: z.enum(["pending", "published", "removed"]),
  reason: z.enum(reasons).nullable(),
  submittedAt: z.iso.datetime(),
  decidedAt: z.iso.datetime().optional(),
});

/** Invalid optional comments never discard a separate receipt. The preview has no real roles. */
export function readFeedback(raw: unknown, orders: DemoOrder[], offers: DemoOffer[]): Review[] {
  const reviews: Review[] = [];
  if (!Array.isArray(raw)) return reviews;
  const indexed = new Map(orders.map((o) => [o.id, o]));
  const known = new Map(offers.map((o) => [o.id, o]));
  const seen = new Set<string>();
  for (const value of raw) {
    const read = saved.safeParse(value);
    if (!read.success) continue;
    const r = read.data;
    if (
      seen.has(r.id) ||
      r.id !== r.orderId + "--" + r.offerId ||
      !feedbackContent({ ...r, received: true }) ||
      (r.status === "pending") !== !r.decidedAt ||
      (r.status === "removed") !== !!r.reason
    )
      continue;
    const order = indexed.get(r.orderId),
      offer = known.get(r.offerId);
    const line = order?.lines.find((l) => l.offerId === r.offerId);
    if (
      !order ||
      !offer ||
      !line ||
      !feedbackOptions(order, []).eligible.includes(r.offerId) ||
      r.title !== line.title ||
      r.productId !== offer.productId ||
      line.sellerId !== offer.sellerId ||
      line.skuId !== offer.skuId
    )
      continue;
    reviews.push(r);
    seen.add(r.id);
  }
  return reviews;
}
