import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { loadIntake, type IntakeSource } from "@/lib/seller-intake";
import type { SupabaseClient } from "@supabase/supabase-js";

/* ------------------------------------------------------------------ */
/* M1V-1D — Seller application & verification workflow                 */
/* Every read and write goes through a security-definer RPC.           */
/* No client-supplied approval metadata, no direct table access.       */
/* ------------------------------------------------------------------ */

// The two adapters have disjoint allowlists. The review endpoint is
// deliberately absent from the member intake surface.
const operations = new Set([
  "seller_get_legal_identity",
  "seller_get_application",
  "seller_upsert_legal_identity",
  "seller_upsert_legal_identifier",
  "seller_upsert_application",
  "seller_submit_application",
  "seller_request_market_review_v1",
  "seller_reopen_application_v1",
]);
// A reviewed optional function may be absent from a hosted installation.
// Failure must leave a draft and must never route through another market.
export const memberIntake: IntakeSource = {
  actor: async () => {
    const { data, error } = await supabase.auth.getUser();
    return error ? null : (data.user?.id ?? null);
  },
  call: async (method, args) => {
    if (!operations.has(method)) throw new Error("operation");
    const { data, error } = await (supabase as Pick<SupabaseClient, "rpc">).rpc(method, args);
    if (error) throw new Error("intake");
    return data;
  },
};

export function useSellerIntake(actor: string, company: string) {
  return useQuery({
    queryKey: ["seller", "application", actor, company],
    queryFn: () => loadIntake(memberIntake, actor, company),
    enabled: !!actor && !!company,
    gcTime: 0,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export const reviewerSource = {
  actor: memberIntake.actor,
  async call(method: string, args: Record<string, unknown>): Promise<unknown> {
    if (!["admin_list_seller_applications", "review_seller_application_v2"].includes(method))
      throw new Error("operation");
    const { data, error } = await (supabase as Pick<SupabaseClient, "rpc">).rpc(method, args);
    if (error) throw new Error("review");
    return data;
  },
};
