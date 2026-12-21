import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { assertSellerAccount, type CatalogueClient } from "./seller-fields";
import { guid, invalidReport, type Scope } from "./workspace-access";

export const destinations = ["NL", "BE", "DE", "FR"] as const;
export type Destination = (typeof destinations)[number];
const country = z.enum(destinations);
const time = z.iso.datetime({ offset: true });
const identity = z.object({ sku: guid, product: guid.nullable() });
type Key = z.infer<typeof identity>;
const facts = identity.extend({
  price_minor: z.int().positive().nullable(),
  price_until: time.nullable(),
  price_conflict: z.boolean(),
  publication: z.enum(["not_ready", "ready", "published", "paused", "withdrawn"]).nullable(),
  tax_approved: z.boolean(),
  assignments: z.array(
    z.object({
      origin: z.string().trim().min(1).max(500),
      mode: z.enum(["merchant_fulfilled", "platform_fulfilled"]),
    }),
  ),
});
const response = z.object({
  actor: guid,
  company: guid,
  store: guid,
  market: country,
  currency: z.literal("EUR"),
  observed: time,
  items: z.array(facts).min(1).max(24),
});
export type StoreFacts = z.infer<typeof response>;
function selection(scope: Scope, market: Destination, rows: Key[]) {
  if (
    !guid.safeParse(scope.actor).success ||
    !guid.safeParse(scope.company).success ||
    !guid.safeParse(scope.store).success ||
    !country.safeParse(market).success ||
    !z.array(identity).min(1).max(24).safeParse(rows).success ||
    new Set(rows.map((r) => r.sku)).size !== rows.length
  )
    invalidReport();
}

export function checkFacts(raw: unknown, scope: Scope, market: Destination, rows: Key[]) {
  selection(scope, market, rows);
  const data = response.safeParse(raw);
  if (!data.success) invalidReport();
  const page = data.data;
  if (
    page.company !== scope.company ||
    page.actor !== scope.actor ||
    page.store !== scope.store ||
    page.market !== market ||
    page.items.length !== rows.length
  )
    invalidReport();
  page.items.forEach((value, i) => {
    if (
      value.sku !== rows[i].sku ||
      value.product !== rows[i].product ||
      (value.price_conflict && value.price_minor !== null) ||
      (value.price_until !== null &&
        (value.price_minor === null ||
          Date.parse(value.price_until) <= Date.parse(page.observed))) ||
      (!value.product && value.tax_approved)
    )
      invalidReport();
  });
  return page;
}

/** Read-only optional endpoint. Never fall back to a highest version, a
 * different country, another store's publication or a user-entered price. */
export async function readFacts(
  db: CatalogueClient,
  scope: Scope,
  market: Destination,
  rows: Key[],
) {
  selection(scope, market, rows);
  await assertSellerAccount(db, scope.actor);
  const { data, error } = await (db as Pick<SupabaseClient, "rpc">).rpc("seller_store_facts_v1", {
    p_company_id: scope.company,
    p_store_id: scope.store,
    p_destination: market,
    p_skus: rows.map((r) => r.sku),
  });
  if (error) throw Error("facts_unavailable");
  const report = checkFacts(data, scope, market, rows);
  await assertSellerAccount(db, scope.actor);
  return report;
}
