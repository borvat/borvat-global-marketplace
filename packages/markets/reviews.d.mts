import type { MarketLanguage } from "./index.mjs";
export const reasons: readonly ["private", "irrelevant", "abusive"];
export type ReviewReason = (typeof reasons)[number];
export type Decision = "publish" | ReviewReason;
export type ReviewContent = {
  comment: string;
  stars: number;
  language: MarketLanguage;
};
export type ReviewInput = ReviewContent & { received: boolean };
export type ReviewStatus = "pending" | "published" | "removed";
export type ReviewArrival = {
  parcel: number;
  parcels: number;
  deliveredAt: string;
};
export type Review = ReviewContent & {
  arrival?: ReviewArrival;
  id: string;
  orderId: string;
  offerId: string;
  productId: string;
  title: string;
  status: ReviewStatus;
  reason: ReviewReason | null;
  submittedAt: string;
  decidedAt?: string;
};
export type PublicFeedback = Record<
  string,
  {
    count: number;
    sum: number;
    latest: (ReviewContent & { submittedAt: string })[];
  }
>;
export type FeedbackOptions = {
  eligible: string[];
  submitted: Review[];
  arrivals?: Record<string, ReviewArrival>;
};
export type ModerationQueue = {
  items: Review[];
  pending: number;
  total: number;
  page: number;
  pages: number;
};
export function feedbackContent(input: unknown): ReviewContent | null;
export function moderateFeedback(
  current: ReviewStatus,
  decision: Decision,
): { status: "published" | "removed"; reason: ReviewReason | null } | null;
export function publicFeedback(records: Review[]): PublicFeedback;
