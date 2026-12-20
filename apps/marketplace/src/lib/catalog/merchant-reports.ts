// Read-only reports for the authenticated seller account. They cannot grant
// a subscription, spend a budget, contact a supplier or change inventory.
import { z } from "zod";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";
import { scoreAdCandidate } from "../ads/ranking";
import { vipPlan, vipUsage } from "../vip/plans";
import { estimateSourcingLot } from "../sourcing/estimate";
import { sellerRole } from "../seller-operations";
import { assertSellerAccount, type CatalogueClient } from "./seller-fields";
import { collect, invalidReport, guid } from "./workspace-access";

export async function readSellerReport<T>(
  db: CatalogueClient,
  owner: string,
  read: (auth: { user: { id: string } }) => Promise<T>,
) {
  if (!guid.safeParse(owner).success) invalidReport();
  const { data: auth, error } = await db.auth.getUser();
  if (error || !auth.user || auth.user.id !== owner) invalidReport();
  await sellerRole(db, owner);
  const items = await read({ user: { id: auth.user.id } });
  await sellerRole(db, owner);
  await assertSellerAccount(db, owner);
  return items;
}

const n = z.int().min(0).max(2147483647);
const time = z.iso.datetime({ offset: true });
const label = z
  .string()
  .trim()
  .min(1)
  .max(256)
  .refine((t) => !hasContact(t));
const ref = z
  .string()
  .min(1)
  .max(256)
  .refine((v) => v.trim() === v && !/[\p{Cc}\p{Cf}]/u.test(v));
const money = z.literal("EUR");

export const planShape = z.object({
  seller_id: guid,
  plan_code: z.enum(["standard", "vip", "vip_plus"]).nullable(),
  tier: z.enum(["standard", "vip"]),
  monthly_generation_limit: n,
  generations_used_this_month: n,
  active: z.boolean(),
  current_period_start: time.nullable(),
  current_period_end: time.nullable(),
});
export function entitlement(owner: string, rows: z.infer<typeof planShape>[], now: number) {
  if (!rows.length) return null;
  if (rows.length !== 1 || !Number.isFinite(now)) invalidReport();
  const row = planShape.parse(rows[0]);
  if (row.seller_id !== owner || !row.plan_code) invalidReport();
  const standard = row.plan_code === "standard";
  if (
    (row.tier === "standard") !== standard ||
    row.monthly_generation_limit !== vipPlan(row.plan_code).monthlyGenerationLimit ||
    (standard && row.active) ||
    (!standard &&
      (!row.current_period_start ||
        !row.current_period_end ||
        Date.parse(row.current_period_start) >= Date.parse(row.current_period_end)))
  )
    invalidReport();
  return { ...vipUsage(row, new Date(now)), start: row.current_period_start, enabled: row.active };
}

const shop = { seller_id: guid, commerce_seller_id: ref };
const product = { ...shop, product_id: ref, offer_id: ref };
const linkShape = z.object({ ...shop, active: z.literal(true) });
export const adShape = z.object({
  ...product,
  id: guid,
  daily_budget_cents: n.max(50000),
  currency: money,
  status: z.enum(["draft", "pending_review", "approved_paused", "paused", "rejected"]),
  created_at: time,
});
const metricsShape = z
  .object({
    ...shop,
    source: z.literal("server_aggregate"),
    computed_at: time,
    delivered_orders: n,
    returned_orders: n,
    rating_average: z.number().min(1).max(5).nullable(),
    review_count: n,
  })
  .refine((m) => m.returned_orders <= m.delivered_orders);
const stockShape = z
  .object({
    ...product,
    sku_id: ref,
    variant_name: ref,
    pack_quantity: n.min(1),
    offer_state: z.enum(["published", "draft", "review"]),
    on_hand_quantity: n,
    reserved_quantity: n,
    version: z.int().positive(),
    updated_at: time,
  })
  .refine((s) => s.reserved_quantity <= s.on_hand_quantity);
export function projectAd(
  c: z.infer<typeof adShape>,
  snapshot: unknown,
  quality: unknown,
  now: number,
) {
  const match = (
    row: z.infer<typeof linkShape> | z.infer<typeof metricsShape> | z.infer<typeof stockShape>,
  ) => c.seller_id === row.seller_id && c.commerce_seller_id === row.commerce_seller_id;
  if (!Number.isFinite(now) || Date.parse(c.created_at) > now) invalidReport();
  const s = snapshot === null ? null : stockShape.parse(snapshot);
  const m = quality === null ? null : metricsShape.parse(quality);
  if (
    s &&
    (!match(s) ||
      s.product_id !== c.product_id ||
      s.offer_id !== c.offer_id ||
      Date.parse(s.updated_at) > now)
  )
    invalidReport();
  if (m && (!match(m) || Date.parse(m.computed_at) > now)) invalidReport();
  const stock = s
    ? {
        state: s.offer_state,
        free: s.on_hand_quantity - s.reserved_quantity,
        pack: s.pack_quantity,
        sku: s.sku_id,
        variant: s.variant_name,
        observed: s.updated_at,
      }
    : null;
  const score = stock
    ? scoreAdCandidate({
        campaignId: c.id,
        offerId: c.offer_id,
        status: c.status,
        dailyBudgetCents: c.daily_budget_cents,
        availableQuantity: stock.free,
        offerState: stock.state,
        metrics: m
          ? {
              source: m.source,
              reviewCount: m.review_count,
              ratingAverage: m.rating_average,
              deliveredOrders: m.delivered_orders,
              returnedOrders: m.returned_orders,
            }
          : null,
      })
    : null;
  return {
    id: c.id,
    product: c.product_id,
    offer: c.offer_id,
    shop: c.commerce_seller_id,
    budget: c.daily_budget_cents,
    status: c.status,
    created: c.created_at,
    computed: m?.computed_at ?? null,
    stock,
    score,
  };
}

export async function campaignReport(
  db: CatalogueClient,
  owner: string,
  ads: z.infer<typeof adShape>[],
  now: number,
) {
  if (!ads.length) return [];
  if (ads.some((c) => c.seller_id !== owner)) invalidReport();
  const links = () =>
    collect(
      (a, b) =>
        db
          .from("seller_commerce_identities")
          .select("seller_id,commerce_seller_id,active", { count: "exact" })
          .eq("seller_id", owner)
          .eq("active", true)
          .order("commerce_seller_id")
          .range(a, b),
      linkShape,
      (c) => c.commerce_seller_id,
    );
  const visible = await links();
  const allowed = new Set(visible.map((x) => x.commerce_seller_id));
  if (
    visible.some((r) => r.seller_id !== owner) ||
    ads.some((c) => !allowed.has(c.commerce_seller_id))
  )
    invalidReport();
  const quality = await collect(
    (a, b) =>
      db
        .from("seller_ad_quality_metrics")
        .select(
          "seller_id,commerce_seller_id,computed_at,delivered_orders,returned_orders,rating_average,review_count,source",
          { count: "exact" },
        )
        .eq("seller_id", owner)
        .order("commerce_seller_id")
        .range(a, b),
    metricsShape,
    (m) => m.commerce_seller_id,
  );
  if (quality.some((m) => m.seller_id !== owner)) invalidReport();
  const evidence = new Map(quality.map((m) => [m.commerce_seller_id, m]));
  const offers = Array.from(new Set(ads.map((c) => c.offer_id))),
    stock = new Map<string, z.infer<typeof stockShape>>();
  // Bound both the URL and the pages for a seller with many campaigns.
  for (let offset = 0; offset < offers.length; ) {
    const ids: string[] = [];
    let size = 0;
    while (offset < offers.length && ids.length < 40 && size < 2000) {
      const offer = offers[offset++];
      ids.push(offer);
      size += encodeURIComponent(offer).length + 4;
    }
    const slice = await collect(
      (a, b) =>
        db
          .from("offer_inventory_snapshots")
          .select(
            "seller_id,commerce_seller_id,offer_id,product_id,sku_id,variant_name,pack_quantity,offer_state,on_hand_quantity,reserved_quantity,updated_at,version",
            { count: "exact" },
          )
          .eq("seller_id", owner)
          .in("offer_id", ids)
          .order("offer_id")
          .range(a, b),
      stockShape,
      (item) => item.offer_id,
    );
    for (const entry of slice) {
      if (entry.seller_id !== owner || !ids.includes(entry.offer_id) || stock.has(entry.offer_id))
        invalidReport();
      stock.set(entry.offer_id, entry);
    }
  }
  if (JSON.stringify(visible) !== JSON.stringify(await links())) invalidReport();
  return ads.map((c) =>
    projectAd(c, stock.get(c.offer_id) ?? null, evidence.get(c.commerce_seller_id) ?? null, now),
  );
}

export const lotShape = z
  .object({
    id: guid,
    title: label,
    category: label,
    country_origin: label,
    warehouse_country: label,
    currency: money,
    ready_stock_quantity: n,
    moq: n.min(1),
    unit_price_cents: n,
    incoterm: z.enum(["EXW", "FCA", "FOB", "CIF", "DAP", "DDP"]).nullable(),
    lead_time_days: n.nullable(),
    valid_until: time.nullable(),
    freight_cents_per_unit: n.nullable(),
    duty_cents_per_unit: n.nullable(),
    insurance_cents_per_unit: n.nullable(),
    handling_cents_per_unit: n.nullable(),
    warehousing_cents_per_unit: n.nullable(),
    platform_fee_cents_per_unit: n.nullable(),
    payment_fee_cents_per_unit: n.nullable(),
    target_sale_price_cents: n.nullable(),
    cost_source: z
      .enum(["admin_estimate", "supplier_quote", "forwarder_quote", "customs_estimate"])
      .nullable(),
    evidence_total_count: n,
    evidence_verified_count: n,
    certificate_status: z.enum(["verified", "missing", "pending", "expired", "rejected"]),
    certificate_expires_at: time.nullable(),
  })
  .refine(
    (row) =>
      row.moq <= row.ready_stock_quantity &&
      row.evidence_verified_count <= row.evidence_total_count,
  );
type Lot = z.infer<typeof lotShape>;
export function projectLot(row: Lot, now: number) {
  // The legacy view aggregates statuses and expiry separately. Display
  // only fully covered aggregate evidence. No admission or safety claim.
  const evidence =
    !!row.certificate_expires_at &&
    Date.parse(row.certificate_expires_at) > now &&
    row.certificate_status === "verified" &&
    row.evidence_total_count > 0 &&
    row.evidence_total_count === row.evidence_verified_count;
  const estimate = estimateSourcingLot({
    certificateStatus: evidence ? "verified" : "missing",
    readyStockQuantity: row.ready_stock_quantity,
    moq: row.moq,
    unitPriceCents: row.unit_price_cents,
    freightCentsPerUnit: row.freight_cents_per_unit,
    dutyCentsPerUnit: row.duty_cents_per_unit,
    insuranceCentsPerUnit: row.insurance_cents_per_unit,
    handlingCentsPerUnit: row.handling_cents_per_unit,
    warehousingCentsPerUnit: row.warehousing_cents_per_unit,
    platformFeeCentsPerUnit: row.platform_fee_cents_per_unit,
    paymentFeeCentsPerUnit: row.payment_fee_cents_per_unit,
    targetSalePriceCents: row.target_sale_price_cents,
    evidenceTotalCount: row.evidence_total_count,
    evidenceVerifiedCount: row.evidence_verified_count,
  });
  return { row, evidence, estimate };
}
export function pickLots(rows: Lot[], now: number) {
  if (!Number.isFinite(now)) invalidReport();
  return rows
    .filter((r) => !r.valid_until || Date.parse(r.valid_until) > now)
    .map((r) => projectLot(r, now));
}
