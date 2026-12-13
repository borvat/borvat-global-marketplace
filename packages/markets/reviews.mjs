/** The same content and moderation rules apply in both rehearsal hosts. */
import { isLanguage } from "./index.mjs";
export const reasons = Object.freeze(["private", "irrelevant", "abusive"]);
export function feedbackContent(input) {
  if (
    !input ||
    typeof input.comment !== "string" ||
    !Number.isInteger(input.stars) ||
    input.stars < 1 ||
    input.stars > 5 ||
    !isLanguage(input.language) ||
    input.received !== true
  )
    return null;
  const comment = input.comment.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (
    comment.length < 10 ||
    comment.length > 500 ||
    /[@\p{Cc}]|(?:www\.|https?:\/\/)|(?:\d[\s()+.-]*){7}/iu.test(comment)
  )
    return null;
  return { comment, stars: input.stars, language: input.language };
}
export function moderateFeedback(current, decision) {
  if (!["pending", "published"].includes(current)) return null;
  if (decision === "publish" && current === "pending")
    return { status: "published", reason: null };
  if (reasons.includes(decision))
    return { status: "removed", reason: decision };
  return null;
}
export function publicFeedback(records) {
  const groups = new Map();
  for (const entry of records) {
    if (entry.status !== "published") continue;
    const key = entry.productId;
    const group = groups.get(key) ?? { count: 0, sum: 0, latest: [] };
    group.count++;
    group.sum += entry.stars;
    if (group.latest.length < 5) {
      const { stars, comment, language, submittedAt } = entry;
      group.latest.push({ stars, comment, language, submittedAt });
    }
    groups.set(key, group);
  }
  return Object.fromEntries(groups);
}
