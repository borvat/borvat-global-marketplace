// Optional, read-only store projection. Loading a shop must not download
// its catalogue or request a carrier, payment, ETA or inventory operation.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { gtinKey } from "../../../../../packages/markets/gtin.mjs";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";
import { assertSellerAccount, type CatalogueClient } from "../catalog/seller-fields";
import { destinations } from "../catalog/store-facts";
import { guid, type Scope, type DirectoryItem } from "../catalog/workspace-access";
import { instant, readWindow, startRead } from "./read-window";

export type Lookup = "barcode" | "sku";
// A numeric SKU might be another article's valid EAN. Never merge the two
// namespaces or convert an invalid scan to a seller SKU lookup.
export function shippingKey(mode: Lookup, input: string) {
  if (typeof input !== "string") return null;
  const needle = input.trim();
  if (mode === "barcode") return gtinKey(needle);
  return mode === "sku" &&
    /^[A-Za-z0-9][A-Za-z0-9./_-]{0,119}$/.test(needle) &&
    !/^www\./i.test(needle)
    ? needle
    : null;
}

const storeSteps = [
  "profile",
  "package",
  "multi",
  "special",
  "origin",
  "promise",
  "schedule",
] as const;
const checks = [
  "selection",
  "lane",
  "rule",
  "volume",
  "binding",
  "weekdays",
  "calendar",
  "configured",
] as const;
const timestamp = z.iso
  .datetime({ offset: true })
  .refine((value) => Number.isFinite(Date.parse(value)) && !/\.\d{7}/.test(value));
const display = z
  .string()
  .min(1)
  .max(500)
  .refine((v) => v.trim() === v && !/[@\p{Cc}\p{Bidi_Control}]/u.test(v));
const item = z.strictObject({
  sku: guid,
  product: guid,
  code: display,
  title: display.refine((v) => !hasContact(v)),
});
const observation = z.strictObject({
  country: z.enum(destinations),
  price: z.int().positive().nullable(),
  until: timestamp.nullable(),
  conflict: z.boolean(),
  tax: z.boolean(),
  step: z.enum([...storeSteps, ...checks]),
});
const response = z.strictObject({
  actor: guid,
  company: guid,
  store: guid,
  slug: display,
  name: display,
  mode: z.enum(["barcode", "sku"]),
  key: z.string(),
  observed: timestamp,
  expires: timestamp,
  item: item.nullable(),
  markets: z.array(observation).max(4),
});
export type StoreCheck = z.infer<typeof response>;
export type ShippingStep = StoreCheck["markets"][number]["step"];
const expiry = readWindow<StoreCheck>();
export const shippingRemaining = expiry.remaining;

function stop(reason: "unavailable" | "expired" = "unavailable"): never {
  throw Error("shipping_" + reason);
}

export async function storeCheck(
  db: CatalogueClient,
  scope: Scope,
  member: DirectoryItem,
  mode: Lookup,
  input: string,
  signal?: AbortSignal,
): Promise<StoreCheck> {
  const start = startRead();
  const key = shippingKey(mode, input);
  if (
    !key ||
    !scope.store ||
    !guid.safeParse(scope.store).success ||
    !guid.safeParse(scope.company).success ||
    !guid.safeParse(scope.actor).success ||
    scope.company !== member.company_id ||
    scope.store !== member.store_id ||
    member.store_status !== "active"
  )
    stop();
  const verify = async () => {
    if (signal?.aborted) stop();
    try {
      await assertSellerAccount(db, scope.actor);
    } catch {
      stop();
    }
    if (signal?.aborted) stop();
  };
  const args = {
    p_actor: scope.actor,
    p_company: scope.company,
    p_store: scope.store,
    p_mode: mode,
    p_key: key,
  };
  await verify();
  // The candidate is outside the deployed schema and has a strict response
  // contract. There is deliberately no fallback to raw table queries.
  const result = await (db as Pick<SupabaseClient, "rpc">)
    .rpc("seller_shipping_check_v1", args)
    .abortSignal(signal ?? AbortSignal.timeout(10000));
  if (result.error) stop();
  const parsed = response.safeParse(result.data);
  if (!parsed.success) stop();
  const current = parsed.data;
  if (
    current.actor !== args.p_actor ||
    current.company !== args.p_company ||
    current.store !== args.p_store ||
    current.slug !== member.store_slug ||
    current.name !== member.store_name ||
    current.mode !== mode ||
    current.key !== key ||
    current.markets.length !== (current.item ? destinations.length : 0) ||
    (current.item && mode === "sku" && current.item.code.toLowerCase() !== key.toLowerCase())
  )
    stop();
  const shared = current.markets.find((x) => storeSteps.some((step) => step === x.step))?.step;
  current.markets.forEach((v, i) => {
    if (
      v.country !== destinations[i] ||
      (shared && shared !== v.step) ||
      (v.conflict && v.price !== null) ||
      (v.until !== null && (v.price === null || instant(v.until) < instant(current.expires)))
    )
      stop();
  });
  if (!expiry.accept(current, start)) stop("expired");
  await verify();
  if (!(shippingRemaining(current) > 0)) stop("expired");
  return current;
}
