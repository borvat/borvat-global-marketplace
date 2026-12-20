import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

type Proposal = {
  p_product_id: string;
  p_expected_version: string;
  p_kind: "title" | "description" | "price";
  p_before: Record<string, unknown>;
  p_after: Record<string, unknown>;
  p_note: string | null;
};
const receipt = z.strictObject({ id: z.uuid(), status: z.literal("pending"), reused: z.boolean() });

// Optional extension in scripts/commerce-integration/proposal-lab. Fail closed
// when absent. Never fall back to direct inserts or an admin client.
export async function recordProposal(client: Pick<SupabaseClient, "rpc">, proposal: Proposal) {
  const { data, error } = await client.rpc("record_product_suggestion_v1", proposal);
  if (error) throw Error("unconfirmed");
  return receipt.parse(data);
}
