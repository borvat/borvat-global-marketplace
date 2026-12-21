// Same seller transition, without a network, live identity or mail adapter.
import { sellerTransition } from "@/lib/seller-operations";
import { sample, supabase, account } from "./sample.mjs";
export const updateOrderItemStatus = async ({ data }) => {
  if (!sample.operations) throw Error("Unexpected transition");
  sample.actions.push("order transition");
  return sellerTransition(supabase, account(), data);
};
