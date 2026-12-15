import type { DemoSnapshot } from "./demo-adapter";
import { basketPlan } from "./basket-plan";
import { listReview } from "./list-pricing";
import { listItem, type ShoppingList } from "./shopping-lists";

/** Consider the list alone. Personal basket contents never influence a saved choice. */
export function listSaving(snapshot: DemoSnapshot, list: ShoppingList) {
  const review = listReview(snapshot, list.country, list.lines);
  if (!review) return null;
  const plan = basketPlan({ ...snapshot, cart: review.cart }, list.country);
  if (!plan || plan.before.total !== review.standalone.total) return null;
  const replacements = new Map(plan.changes.map((change) => [change.source.id, change.target]));
  const lines = list.lines.map((l) =>
    replacements.has(l.offerId) ? listItem(replacements.get(l.offerId)!, l.quantity) : l,
  );
  const updated = listReview(snapshot, list.country, lines);
  if (
    !updated ||
    updated.standalone.total !== plan.after.total ||
    plan.after.total >= plan.before.total
  )
    return null;
  return { plan, lines };
}
export function checkedListSaving(snapshot: DemoSnapshot, list: ShoppingList, key: string) {
  const suggestion = listSaving(snapshot, list);
  if (!suggestion || suggestion.plan.key !== key)
    throw Error("Je lijstje of je mandje is gewijzigd. Controleer het totaal opnieuw.");
  return { ...list, lines: suggestion.lines };
}
