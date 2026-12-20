import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";

export type CatalogueClient = SupabaseClient<Database>;
export async function assertSellerAccount(db: CatalogueClient, seller: string) {
  const { data, error } = await db.auth.getUser();
  if (error || !seller.trim() || data.user?.id !== seller) throw new Error("account_changed");
}

// Public article fields and optional feedback do not provide a side channel
// for direct contact. The content filter supplements the account boundary.
export function validCopy(value: unknown, kind: "description" | "title" | "note"): value is string {
  if (
    typeof value !== "string" ||
    value !== value.trim() ||
    value.length < (kind === "note" ? 1 : 3) ||
    value.length > { description: 4000, title: 200, note: 500 }[kind]
  )
    return false;
  const compact = kind === "title" ? value : value.replace(/\r?\n/g, " ");
  if (/\p{Cc}|[\u202A-\u202E\u2066-\u2069]/u.test(compact)) return false;
  for (let offset = 0; offset < compact.length; offset += 1500)
    if (hasContact(compact.slice(offset, offset + 2000))) return false;
  return true;
}
