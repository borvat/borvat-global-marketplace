import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { readStore, storeSlug, type StoreRead } from "@/lib/catalog/public-store";

/** M1V-1C. A separate public client cannot inherit a browser session,
 * service key, private profile or company administration permissions. */
export const getPublicStoreProfile = createServerFn({ method: "GET" })
  .validator((data: { slug: string }) => ({ slug: storeSlug(data?.slug) }))
  .handler(async ({ data }): Promise<StoreRead> => {
    if (!data.slug) return { state: "absent" };
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key || key.startsWith("sb_secret_")) return { state: "unavailable" };
    try {
      const client = createClient<Database>(url, key, {
        auth: {
          storage: undefined,
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });
      return await readStore(client, data.slug);
    } catch {
      return { state: "unavailable" };
    }
  });
