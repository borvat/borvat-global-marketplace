/** One private test conversation per purchased line. No warehouse or payment effects. */
import { isLanguage } from "./index.mjs";
export const topics = Object.freeze([
  "delivery",
  "wrongItem",
  "damage",
  "refund",
  "other",
]);
const day = 86_400_000;
export const responseWarningMs = 6 * 3_600_000;
const outcomes = Object.freeze({
  open: "waitingSeller",
  escalate: "review",
  accept: "decided",
  decline: "decided",
  appeal: "appealed",
  confirm: "closed",
  revise: "closed",
  close: "closed",
});
export function actionOptions(thread, role, now = Date.now()) {
  if (!thread) return role === "buyer" ? ["open"] : [];
  const exchange = thread.events.length < 40 ? ["reply"] : [];
  switch (thread.state) {
    case "waitingSeller":
      if (role === "seller") return [...exchange, "escalate"];
      if (role === "buyer") return ["escalate", "close"];
      break;
    case "waitingBuyer":
      if (role === "buyer") return [...exchange, "escalate", "close"];
      if (role === "seller") return ["escalate"];
      break;
    case "review":
      if (role === "admin") return ["accept", "decline"];
      break;
    case "decided":
      if (["seller", "buyer"].includes(role) && now < Date.parse(thread.dueAt))
        return ["appeal"];
      break;
    case "appealed":
      if (role === "admin") return ["confirm", "revise"];
      break;
  }
  return [];
}
export function caseMessage(value) {
  if (typeof value !== "string" || value.length > 1000) return null;
  const body = value.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (
    body.length < 10 ||
    body.length > 750 ||
    /[@\p{Cc}]|(?:www\.|https?:\/\/)|(?:\p{Nd}[\s()+.-]*){7}/iu.test(body)
  )
    return null;
  return body;
}
/**
 * Rebuild the event from the authenticated role and server clock.
 * A retry may repeat the last acknowledged content but may not overwrite it.
 */
export function advance(thread, role, input, at) {
  const now = Date.parse(at);
  const version = thread?.events.length ?? 0;
  if (
    !input ||
    !Number.isSafeInteger(input.version) ||
    input.version < 0 ||
    !isLanguage(input.language) ||
    !Number.isFinite(now)
  )
    return { error: "INVALID_CASE" };
  const { action, language } = input;
  const topic = thread?.topic ?? input.topic;
  const body = caseMessage(input.message);
  if (
    !body ||
    !topics.includes(topic) ||
    (input.topic != null && input.topic !== topic)
  )
    return { error: "INVALID_CASE" };
  const latest = thread?.events.at(-1);
  if (
    latest &&
    input.version === version - 1 &&
    latest.role === role &&
    latest.action === action &&
    latest.language === language &&
    latest.message === body
  )
    return { thread, replay: true };
  if (input.version !== version) return { error: "STALE_CASE" };
  if (!actionOptions(thread, role, now).includes(action))
    return { error: "CASE_ACTION_UNAVAILABLE" };
  const state =
    action === "reply"
      ? role === "seller"
        ? "waitingBuyer"
        : "waitingSeller"
      : outcomes[action];
  const days =
    state === "decided"
      ? 14
      : ["review", "appealed", "waitingSeller"].includes(state)
        ? 2
        : 0;
  const prior = thread?.events ?? [];
  const event = { action, role, language, message: body, at };
  return {
    thread: {
      topic,
      state,
      dueAt: days ? new Date(now + days * day).toISOString() : null,
      events: [...prior, event],
    },
    replay: false,
  };
}
