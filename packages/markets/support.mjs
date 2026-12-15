/** One timeline per purchased line. The platform is the only party that
 * can read both sides. A referral is a new question, never a forwarded chat.
 */
import { isLanguage } from "./index.mjs";
import { hasContact } from "./private-contact.mjs";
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
  open: "waitingPlatform",
  consult: "waitingSeller",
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
  const version = thread.version ?? thread.events.length;
  if (thread.kind === "question") {
    // A question before checkout has no claim, settlement or dispute. Keep
    // a final answer and a buyer close available even at the message limit.
    if (thread.state === "closed") return [];
    if (role === "buyer")
      return thread.state === "waitingBuyer" && version < 39
        ? ["reply", "close"]
        : ["close"];
    if (role === "seller" && thread.state === "waitingSeller" && version < 39)
      return ["reply"];
    if (
      role === "admin" &&
      ["waitingPlatform", "waitingSeller"].includes(thread.state) &&
      version < 40
    )
      return thread.state === "waitingPlatform" &&
        version < 38 &&
        !thread.sellerUnavailable
        ? ["reply", "consult"]
        : ["reply"];
    return [];
  }
  const exchange = version < 40 ? ["reply"] : [];
  switch (thread.state) {
    case "waitingPlatform":
      if (role === "admin")
        return [
          ...exchange,
          ...(version < 38 && !thread.sellerUnavailable ? ["consult"] : []),
          "escalate",
        ];
      if (role === "buyer") return ["escalate", "close"];
      break;
    case "waitingSeller":
      if (role === "seller") return [...exchange, "escalate"];
      if (role === "buyer") return ["escalate", "close"];
      if (role === "admin") return [...exchange, "escalate"];
      break;
    case "waitingBuyer":
      if (role === "buyer") return [...exchange, "escalate", "close"];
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

export function isReferral(event) {
  return event.role === "admin" && event.action === "consult";
}

// Keep the full revision so a hidden reply makes an old draft stale.
// Filtering must run on the server for list, get AND mutation responses.
export function eventsForRole(history, role) {
  if (role === "admin") return history;
  const staff = role === "seller";
  if (staff && !history.some(isReferral)) return null;
  if (!staff && role !== "buyer") return null;
  return history.filter(
    (e) =>
      e.role === role ||
      (e.role === "admin" &&
        e.action !== "escalate" &&
        isReferral(e) === staff),
  );
}
export function caseForRole(thread, role) {
  if (role === "admin") return thread;
  const staff = role === "seller";
  const events = eventsForRole(thread.events, role);
  if (!events) return null;
  const latestDecision = thread.events.findLast(
    (e) =>
      e.role === "admin" &&
      ["accept", "decline", "confirm", "revise"].includes(e.action),
  );
  return {
    orderId: thread.orderId,
    offerId: thread.offerId,
    sellerId: thread.sellerId,
    topic: thread.topic,
    state: thread.state,
    dueAt: thread.dueAt,
    version: thread.version ?? thread.events.length,
    events,
    ...(staff && thread.sellerReadOnly && { sellerReadOnly: true }),
    ...(staff && latestDecision && { outcome: latestDecision.action }),
    ...(staff && thread.outcome && { outcome: thread.outcome }),
  };
}
export function caseMessage(value) {
  if (typeof value !== "string" || value.length > 1000) return null;
  const body = value.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (body.length < 10 || body.length > 750 || hasContact(body)) return null;
  return body;
}
/**
 * Rebuild the event from the authenticated role and server clock.
 * A retry may repeat the last acknowledged content but may not overwrite it.
 */
export function advance(thread, role, input, at) {
  const now = Date.parse(at);
  const version = thread?.version ?? thread?.events.length ?? 0;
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
  if (
    role === "admin" &&
    thread?.events.some(
      (e) =>
        e.role === (action === "consult" ? "buyer" : "seller") &&
        e.message.toLowerCase() === body.toLowerCase(),
    )
  )
    return { error: "WRITE_NEW_MESSAGE" };
  const state =
    action === "reply"
      ? role === "admin"
        ? "waitingBuyer"
        : "waitingPlatform"
      : outcomes[action];
  const days =
    state === "decided"
      ? 14
      : ["review", "appealed", "waitingSeller", "waitingPlatform"].includes(
            state,
          )
        ? 2
        : 0;
  const prior = thread?.events ?? [];
  const event = { action, role, language, message: body, at };
  return {
    thread: {
      topic,
      version: version + 1,
      state,
      dueAt: days ? new Date(now + days * day).toISOString() : null,
      events: [...prior, event],
    },
    replay: false,
  };
}
