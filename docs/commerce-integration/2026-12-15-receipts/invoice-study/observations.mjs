// Fictional model tests only. Use the existing Amsterdam calendar, discarding
// all payout dates. Do not query customer, seller, accounting or order data.
import { deliveryWeek } from "../../../../packages/markets/settlement.mjs";
import { initial, estimate } from "./model.mjs";
export function groups(events) {
  const identities = new Map(),
    samples = new Map();
  for (const entry of events) {
    const { id, issued, shop, company, kind, issuer, successful } = entry;
    if (issuer !== "delegated" || kind !== "original" || successful !== true)
      continue;
    if (
      ![company, shop, id].every(
        (x) => typeof x === "string" && x.length > 0 && x.trim() === x,
      )
    )
      throw new Error("ambiguous identity");
    const { from } = deliveryWeek(issued);
    const key = JSON.stringify([company, id]);
    const reference = JSON.stringify([shop, issued]);
    if (identities.has(key)) {
      if (identities.get(key) !== reference)
        throw new Error("review conflicting document");
      continue;
    }
    identities.set(key, reference);
    const week = JSON.stringify([company, from]);
    const row = samples.get(week) ?? { company, from, originals: 0 };
    row.originals++;
    samples.set(week, row);
  }
  return [...samples.values()]
    .sort(
      (a, b) =>
        a.company.localeCompare(b.company) || a.from.localeCompare(b.from),
    )
    .map((x) => ({
      ...x,
      fee: estimate({ ...initial, originals: x.originals }).fee,
    }));
}
