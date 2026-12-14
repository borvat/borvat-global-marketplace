import type { MarketLanguage } from "./index.mjs";
export const responseWarningMs: number;
export const topics: readonly [
  "delivery",
  "wrongItem",
  "damage",
  "refund",
  "other",
];
export type Topic = (typeof topics)[number];
export type Action =
  | "open"
  | "reply"
  | "escalate"
  | "close"
  | "accept"
  | "decline"
  | "appeal"
  | "confirm"
  | "revise";
export type Participant = "buyer" | "seller" | "admin";
export type CaseEvent = {
  action: Action;
  role: Participant;
  language: MarketLanguage;
  message: string;
  at: string;
};
export type Conversation = {
  topic: Topic;
  state:
    | "waitingSeller"
    | "waitingBuyer"
    | "review"
    | "decided"
    | "appealed"
    | "closed";
  dueAt: string | null;
  events: CaseEvent[];
};
export type SupportCase = Conversation & {
  orderId: string;
  offerId: string;
  sellerId: string;
  needsAnotherReviewer?: true;
  sellerReadOnly?: true;
};
export type CaseInput = {
  version: number;
  action: Action;
  topic?: Topic;
  language: MarketLanguage;
  message: string;
};
export function actionOptions(
  thread: Conversation | undefined,
  role: Participant,
  now?: number,
): Action[];
export function caseMessage(value: unknown): string | null;
export function advance(
  thread: Conversation | undefined,
  role: Participant,
  input: CaseInput,
  at: string,
):
  | { error: "INVALID_CASE" | "STALE_CASE" | "CASE_ACTION_UNAVAILABLE" }
  | { thread: Conversation; replay: boolean };
