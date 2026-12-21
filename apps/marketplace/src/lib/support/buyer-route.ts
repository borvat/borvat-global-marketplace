import { z } from "zod";
import { marketQuery } from "../catalog/store-market";
export const guid = z.uuid();

export type HelpSearch = { item?: string; product?: string; invalid?: true };
export function supportRoute(raw: Record<string, unknown>): HelpSearch {
  const keys = Object.keys(raw);
  if (!keys.length) return {};
  const field = keys[0];
  const id = guid.safeParse(raw[field]);
  return keys.length === 1 && (field === "item" || field === "product") && id.success
    ? { [field]: id.data }
    : { invalid: true };
}

// Keep role, shop and actor out of buyer links. Only the canonical shopping
// preferences may accompany the single, independently authorised source.
export function buyerHelpSearch(raw: Record<string, unknown>): HelpSearch {
  const args = { ...raw };
  for (const key of Object.keys(marketQuery(raw))) delete args[key];
  return supportRoute(args);
}
