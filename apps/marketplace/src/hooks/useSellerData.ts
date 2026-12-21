import { useSyncExternalStore } from "react";
import { z } from "zod";
import { useVerifiedBuyer } from "./use-verified-buyer";
import { assertSellerAccount, validCopy, type CatalogueClient } from "../lib/catalog/seller-fields";
import { nameState, recordChoice } from "../lib/catalog/seller-name";
import { publicSellerName } from "../lib/catalog/public-product-claims";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/* ------------------------------------------------------------------ */
/* Seller Manager reads are scoped by membership. Account changes      */
/* require a verified actor and separate deliberate operations below.  */
/* ------------------------------------------------------------------ */

import {
  type DirectoryItem as SellerWorkspace,
  workspaces as loadDirectory,
  workspaceKey,
} from "../lib/catalog/workspace-access";
export type { SellerWorkspace };
export { workspaceKey };

const ACTIVE_KEY = "borvat.seller.activeWorkspace.";
const changed = "borvat:workspace-changed";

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

export function useSellerWorkspaces() {
  const actor = useVerifiedBuyer();
  return useQuery({
    queryKey: ["seller", "workspaces", actor.id],
    enabled: !!actor.id,
    retry: false,
    queryFn: async () => {
      if (!actor.id) throw new Error("account_changed");
      return loadDirectory(supabase, actor.id);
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
    actor: actor.id,
    checking: workspaces.isFetching,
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
  const [roles, gate, choice] = await Promise.all([
    db.from("user_roles").select("user_id,role").eq("user_id", actor).eq("role", "seller"),
    db.rpc("seller_is_approved_for_publication", { p_seller_id: actor }),
    nameState(db, actor),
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
  if ((!seller || !approved) && !choice?.chosen) return { seller, approved, choice, profile: null };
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
  if (choice?.visible && (!seller || !approved || choice.chosen !== data.seller_shop_name))
    throw Error("profile_changed");
  return { seller, approved, choice, profile: { ...data, choice } };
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
  chosen: string | null,
) {
  const actor = expected.id,
    companyName = chosen === null ? null : publicSellerName(chosen);
  if (!expected.choice || (chosen !== null && (!companyName || !validCopy(companyName, "title"))))
    throw Error("name");
  const { profile, approved, seller } = await sellerAccess(db, actor);
  if (
    !profile?.choice ||
    profile.updated_at !== expected.updated_at ||
    profile.seller_shop_name !== expected.seller_shop_name ||
    profile.choice.revision !== expected.choice.revision ||
    profile.choice.chosen !== expected.choice.chosen ||
    (companyName !== null && (!seller || !approved || !profile.choice.eligible))
  )
    throw Error("stale");
  if (
    companyName === profile.choice.chosen &&
    (companyName === null || profile.seller_shop_name === companyName)
  )
    throw Error("unchanged");
  await recordChoice(db, profile, { seller_shop_name: companyName });
  const saved = await sellerAccess(db, actor);
  if (
    !saved.choice ||
    saved.choice.revision !== profile.choice.revision + 1 ||
    saved.choice.chosen !== companyName ||
    (companyName !== null &&
      (saved.profile?.seller_shop_name !== companyName || !saved.choice.eligible))
  )
    throw Error("unconfirmed");
  return saved;
}
