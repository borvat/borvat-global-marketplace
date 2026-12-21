import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { publicSellerName } from "./public-product-claims";
import { assertSellerAccount, type CatalogueClient } from "./seller-fields";

const choiceShape = z
  .object({
    id: z.guid(),
    revision: z.int().nonnegative().max(2147483647),
    eligible: z.boolean(),
    chosen: z.string().nullable(),
    visible: z.boolean(),
  })
  .refine(
    (row) =>
      (!row.visible || (row.eligible && row.chosen !== null)) &&
      (row.chosen === null || (row.revision > 0 && publicSellerName(row.chosen) === row.chosen)),
  );
export type NameChoice = z.infer<typeof choiceShape>;
type OwnerRecord = {
  id: string;
  updated_at: string;
  seller_shop_name: string | null;
  choice: NameChoice | null;
};

/** The owner can still reach their application and orders when this optional
 * service is absent. Only the name controls become unavailable. */
export async function nameState(db: CatalogueClient, actor: string): Promise<NameChoice | null> {
  try {
    const { data, error } = await (db as Pick<SupabaseClient, "rpc">).rpc("seller_name_state_v1");
    const result = choiceShape.safeParse(data);
    return !error && result.success && result.data.id === actor ? result.data : null;
  } catch {
    return null;
  }
}

/** Submit once. The caller must independently verify a new revision and
 * the resulting public state, including after a lost response. */
export async function recordChoice(
  db: CatalogueClient,
  expected: OwnerRecord,
  display: { seller_shop_name: string | null },
) {
  const companyName = display.seller_shop_name;
  const state = choiceShape.parse(expected.choice);
  if (
    state.id !== expected.id ||
    !z.iso.datetime({ offset: true }).safeParse(expected.updated_at).success ||
    (companyName === null
      ? !state.chosen
      : !state.eligible || publicSellerName(companyName) !== companyName)
  )
    throw Error("name");
  await assertSellerAccount(db, expected.id);
  try {
    await (db as Pick<SupabaseClient, "rpc">).rpc("seller_set_public_name_v1", {
      p_actor: expected.id,
      p_previous: expected.seller_shop_name,
      p_seen: expected.updated_at,
      p_revision: state.revision,
      p_display: { seller_shop_name: companyName },
    });
  } catch {
    // No unsafe fallback to a profile patch.
  }
  await assertSellerAccount(db, expected.id);
}
