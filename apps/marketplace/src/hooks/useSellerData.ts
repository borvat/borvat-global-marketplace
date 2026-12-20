import { useSyncExternalStore } from "react";
import { z } from "zod";
import { useVerifiedBuyer } from "./use-verified-buyer";
import { assertSellerAccount, validCopy, type CatalogueClient } from "../lib/catalog/seller-fields";
import { publicSellerName } from "../lib/catalog/public-product-claims";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/* ------------------------------------------------------------------ */
/* Seller Manager reads are scoped by membership. Account changes      */
/* require a verified actor and separate deliberate operations below.  */
/* ------------------------------------------------------------------ */

export type SellerWorkspace = {
  company_id: string;
  company_name: string;
  store_id: string | null;
  store_slug: string | null;
  store_name: string | null;
  store_status: string | null;
};

export type SellerOverview = {
  active_listings: number;
  draft_listings: number;
  products_no_stock: number;
  low_stock_items: number;
  total_available: number;
  total_reserved: number;
  fulfillment_origins: number;
  action_required: number;
  live_channels: number;
};

export type SellerCatalogRow = {
  sku_id: string;
  product_id: string;
  title: string | null;
  brand: string | null;
  sku_code: string | null;
  product_status: string | null;
  sku_status: string | null;
  price_minor: number | null;
  currency_code: string | null;
  available: number | null;
  reserved: number | null;
  delivery_promise: string | null;
  fulfillment_origin: string | null;
  publication_status: string | null;
  tax_classification: string | null;
  action_reason: string | null;
};

export type SellerInventoryRow = {
  sku_id: string;
  sku_code: string | null;
  title: string | null;
  warehouse_code: string | null;
  warehouse_name: string | null;
  location_code: string | null;
  on_hand: number | null;
  reserved: number | null;
  available: number | null;
  published_quantity: number | null;
  last_movement_at: string | null;
};

export type SellerStoreProfile = {
  store_id: string;
  company_id: string;
  company_name: string | null;
  slug: string | null;
  display_name: string | null;
  description: string | null;
  status: string | null;
  is_primary: boolean | null;
  default_locale: string | null;
  default_currency: string | null;
  country_code: string | null;
  logo_url: string | null;
  banner_url: string | null;
  sales_terms_url: string | null;
  returns_policy_url: string | null;
  created_at: string | null;
  updated_at: string | null;
};

const ACTIVE_KEY = "borvat.seller.activeWorkspace.";
const changed = "borvat:workspace-changed";

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

export function sellerCompanySlug(name: string, suffix: string): string {
  const base =
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 52) || "company";
  const cleanSuffix =
    suffix
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 8) || "new";
  return `${base}-${cleanSuffix}`.slice(0, 64).replace(/-+$/, "");
}

/**
 * First-merchant company link for a newly registered account. The existing
 * companies RLS policy only allows owner_user_id = auth.uid(), and the
 * existing insert trigger creates the owner membership/role. This does not
 * approve the seller application or publish any offer.
 */
export function useCreateSellerCompany() {
  const qc = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: async ({
      name,
      actor,
      requestId,
    }: {
      name: string;
      actor: string;
      requestId: string;
    }) => {
      const companyName = name.trim();
      if (
        companyName.length < 2 ||
        companyName.length > 120 ||
        /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(companyName) ||
        !z.uuid().safeParse(requestId).success
      )
        throw new Error("company");
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError || !user || user.id !== actor) throw new Error("account_changed");
      const slug = sellerCompanySlug(companyName, requestId);
      // Only a private company link. This does not approve the seller.
      try {
        await supabase.from("companies").insert({
          id: requestId,
          name: companyName,
          slug,
          owner_user_id: user.id,
        });
      } catch {
        /* Read the exact request id after a lost response. */
      }
      await assertSellerAccount(supabase, actor);
      const { data, error } = await supabase
        .from("companies")
        .select("id,name,slug,owner_user_id")
        .eq("id", requestId)
        .eq("owner_user_id", actor)
        .maybeSingle();
      await assertSellerAccount(supabase, actor);
      if (
        error ||
        data?.id !== requestId ||
        data.owner_user_id !== actor ||
        data.slug !== slug ||
        data.name !== companyName
      )
        throw new Error("company");
      return data;
    },
    onSuccess: (_, vars) =>
      qc.invalidateQueries({ queryKey: ["seller", "workspaces", vars.actor] }),
  });
}

const authorized = z.array(
  z.object({
    company_id: z.uuid(),
    company_name: z.string().min(1),
    store_id: z.uuid().nullable(),
    store_slug: z.string().nullable(),
    store_name: z.string().nullable(),
    store_status: z.string().nullable(),
  }),
);
export const workspaceKey = (w: SellerWorkspace) => `${w.company_id}:${w.store_id ?? ""}`;
export function useSellerWorkspaces() {
  const actor = useVerifiedBuyer();
  return useQuery({
    queryKey: ["seller", "workspaces", actor.id],
    enabled: !!actor.id,
    retry: false,
    queryFn: async () => {
      if (!actor.id) throw new Error("account_changed");
      await assertSellerAccount(supabase, actor.id);
      const { data, error } = await supabase.rpc("seller_list_workspaces");
      const checked = authorized.safeParse(data);
      await assertSellerAccount(supabase, actor.id);
      if (
        error ||
        !checked.success ||
        new Set(checked.data.map(workspaceKey)).size !== checked.data.length
      )
        throw new Error("workspaces");
      return checked.data;
    },
    staleTime: 30_000,
    gcTime: 0,
  });
}

// Share a choice between the shell and page in this tab only. Neither a
// previous login nor a deleted membership may select another company.
const volatile = new Map<string, string>();
function watchWorkspace(notify: () => void) {
  window.addEventListener(changed, notify);
  return () => window.removeEventListener(changed, notify);
}
function stored(user: string | null) {
  if (!user) return null;
  if (volatile.has(user)) return volatile.get(user) ?? null;
  try {
    return window.sessionStorage.getItem(ACTIVE_KEY + user);
  } catch {
    return null;
  }
}
export function useActiveSellerWorkspace() {
  const actor = useVerifiedBuyer();
  const workspaces = useSellerWorkspaces();
  const key = useSyncExternalStore(
    watchWorkspace,
    () => stored(actor.id),
    () => null,
  );
  const list = actor.id && !workspaces.isError ? (workspaces.data ?? []) : [];
  const active =
    list.find((w) => workspaceKey(w) === key) ?? (!key && list.length === 1 ? list[0] : null);
  function select(w: SellerWorkspace) {
    if (!actor.id || !list.some((item) => workspaceKey(item) === workspaceKey(w))) return;
    const value = workspaceKey(w);
    volatile.set(actor.id, value);
    try {
      window.sessionStorage.setItem(ACTIVE_KEY + actor.id, value);
    } catch {
      /* tab memory only */
    }
    window.dispatchEvent(new Event(changed));
  }
  return {
    workspaces: list,
    active,
    select,
    isLoading: actor.phase === "loading" || workspaces.isLoading,
    error:
      workspaces.error ??
      (!actor.id && actor.phase !== "loading" ? new Error("account_changed") : null),
    refresh: workspaces.refetch,
  };
}

export async function sellerAccess(db: CatalogueClient, actor: string) {
  await assertSellerAccount(db, actor);
  const [roles, gate] = await Promise.all([
    db.from("user_roles").select("user_id,role").eq("user_id", actor).eq("role", "seller"),
    db.rpc("seller_is_approved_for_publication", { p_seller_id: actor }),
  ]);
  if (
    roles.error ||
    !roles.data ||
    roles.data.length > 1 ||
    roles.data.some((r) => r.user_id !== actor || r.role !== "seller") ||
    gate.error ||
    typeof gate.data !== "boolean"
  )
    throw new Error("roles");
  const seller = roles.data.length === 1;
  const approved = gate.data === true;
  await assertSellerAccount(db, actor);
  if (!seller || !approved) return { seller, approved, profile: null };
  const { data, error } = await db
    .from("profiles")
    .select("id,seller_shop_name,updated_at")
    .eq("id", actor)
    .maybeSingle();
  await assertSellerAccount(db, actor);
  if (
    error ||
    data?.id !== actor ||
    !z.iso.datetime({ offset: true }).safeParse(data.updated_at).success ||
    !(data.seller_shop_name === null || typeof data.seller_shop_name === "string")
  )
    throw new Error("profile");
  return { seller, approved, profile: data };
}
export type SellerAccess = Awaited<ReturnType<typeof sellerAccess>>;

export async function enableSeller(db: CatalogueClient, actor: string) {
  const before = await sellerAccess(db, actor);
  if (!before.approved || before.seller) throw new Error("approval");
  await assertSellerAccount(db, actor);
  try {
    await db.rpc("grant_seller_role_from_approved_application");
  } catch {
    /* Check the role, including after a lost reply. */
  }
  const after = await sellerAccess(db, actor);
  if (!after.approved || !after.seller) throw new Error("approval");
  return after;
}

// The public trading name is entered separately. This account-wide
// profile cannot describe a particular warehouse or company membership.
export async function savePublicName(
  db: CatalogueClient,
  expected: NonNullable<SellerAccess["profile"]>,
  chosen: string,
) {
  const actor = expected.id,
    companyName = publicSellerName(chosen);
  if (!companyName || companyName.length > 80 || !validCopy(companyName, "title"))
    throw new Error("name");
  const { profile } = await sellerAccess(db, actor);
  if (
    !profile ||
    profile.updated_at !== expected.updated_at ||
    profile.seller_shop_name !== expected.seller_shop_name
  )
    throw new Error("stale");
  if (profile.seller_shop_name === companyName) throw new Error("unchanged");
  await assertSellerAccount(db, actor);
  try {
    const update = db
      .from("profiles")
      .update({ seller_shop_name: companyName })
      .eq("id", actor)
      .eq("updated_at", profile.updated_at);
    if (profile.seller_shop_name == null) await update.is("seller_shop_name", null);
    else await update.eq("seller_shop_name", profile.seller_shop_name);
  } catch {
    /* Never replace a name just because the read failed. */
  }
  const saved = await sellerAccess(db, actor);
  if (!saved.profile || saved.profile.seller_shop_name !== companyName)
    throw new Error("unconfirmed");
  return saved;
}

export function useSellerOverview(companyId?: string | null, storeId?: string | null) {
  return useQuery({
    queryKey: ["seller", "overview", companyId, storeId],
    enabled: Boolean(companyId),
    queryFn: async () =>
      (
        await rpc<SellerOverview>("seller_store_overview", {
          p_company_id: companyId,
          p_store_id: storeId ?? null,
        })
      )[0] ?? null,
  });
}

export function useSellerCatalog(
  companyId?: string | null,
  storeId?: string | null,
  limit = 200,
  offset = 0,
) {
  return useQuery({
    queryKey: ["seller", "catalog", companyId, storeId, limit, offset],
    enabled: Boolean(companyId),
    queryFn: () =>
      rpc<SellerCatalogRow>("seller_list_catalog", {
        p_company_id: companyId,
        p_store_id: storeId ?? null,
        p_limit: limit,
        p_offset: offset,
      }),
  });
}

export function useSellerInventory(
  companyId?: string | null,
  storeId?: string | null,
  limit = 200,
  offset = 0,
) {
  return useQuery({
    queryKey: ["seller", "inventory", companyId, storeId, limit, offset],
    enabled: Boolean(companyId),
    queryFn: () =>
      rpc<SellerInventoryRow>("seller_list_inventory", {
        p_company_id: companyId,
        p_store_id: storeId ?? null,
        p_limit: limit,
        p_offset: offset,
      }),
  });
}

export function useSellerStoreProfile(companyId?: string | null, storeId?: string | null) {
  return useQuery({
    queryKey: ["seller", "store-profile", companyId, storeId],
    enabled: Boolean(companyId) && Boolean(storeId),
    queryFn: async () =>
      (
        await rpc<SellerStoreProfile>("seller_get_store_profile", {
          p_company_id: companyId,
          p_store_id: storeId,
        })
      )[0] ?? null,
  });
}
