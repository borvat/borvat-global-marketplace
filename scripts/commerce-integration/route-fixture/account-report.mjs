// An account has two rather different shops. Shop O is sold out, and
// its quality metrics must never be copied to the second campaign.
import { person, keyFor, sampleTime } from "./register.mjs";
const dec = "2026-12-01T10:00:00Z";
const end = "2091-02-01T00:00:00Z";
export function reportSample(n = 3) {
  const identities = ["Oost", "West"].map((commerce_seller_id) => ({
    seller_id: person,
    commerce_seller_id,
    active: true,
  }));
  const seller_ad_campaigns = Array.from({ length: n }, (_, i) => ({
    id: keyFor(71000 + i),
    seller_id: person,
    commerce_seller_id: i % 2 ? "West" : "Oost",
    product_id: "lamp-" + i,
    offer_id: "aanbod-" + i,
    daily_budget_cents: 2,
    currency: "EUR",
    status: "approved_paused",
    created_at: sampleTime,
  }));
  const offer_inventory_snapshots = seller_ad_campaigns.map((c, i) => ({
    seller_id: person,
    commerce_seller_id: c.commerce_seller_id,
    product_id: c.product_id,
    offer_id: c.offer_id,
    sku_id: "variant-" + i,
    variant_name: "Wit",
    pack_quantity: i === 1 ? 3 : 1,
    offer_state: i === 2 ? "draft" : "published",
    on_hand_quantity: 5,
    reserved_quantity: i === 0 ? 5 : 1,
    version: 1,
    updated_at: sampleTime,
  }));
  const seller_ad_quality_metrics = [
    {
      seller_id: person,
      commerce_seller_id: "Oost",
      source: "server_aggregate",
      computed_at: dec,
      delivered_orders: 101,
      returned_orders: 4,
      rating_average: 3.91,
      review_count: 8,
    },
    {
      seller_id: person,
      commerce_seller_id: "West",
      source: "server_aggregate",
      computed_at: dec,
      delivered_orders: 3,
      returned_orders: 0,
      rating_average: 4.7,
      review_count: 2,
    },
  ];
  const seller_reel_entitlements = [
    {
      seller_id: person,
      tier: "vip",
      plan_code: "vip",
      active: true,
      monthly_generation_limit: 30,
      generations_used_this_month: 6,
      current_period_start: dec,
      current_period_end: end,
    },
  ];
  const lot = {
    title: "Leeslamp",
    category: "Verlichting",
    country_origin: "DE",
    warehouse_country: "BE",
    moq: 10,
    ready_stock_quantity: 20,
    unit_price_cents: 1200,
    currency: "EUR",
    incoterm: "DDP",
    lead_time_days: 5,
    valid_until: end,
    freight_cents_per_unit: 100,
    duty_cents_per_unit: 100,
    insurance_cents_per_unit: 0,
    handling_cents_per_unit: 0,
    warehousing_cents_per_unit: 0,
    platform_fee_cents_per_unit: 0,
    payment_fee_cents_per_unit: 0,
    target_sale_price_cents: 1300,
    cost_source: "admin_estimate",
    evidence_total_count: 1,
    evidence_verified_count: 1,
    certificate_status: "verified",
    certificate_expires_at: end,
    supplier_code: "never-display-this",
    supplier_contact_private: "never@example.invalid",
  };
  const sourcing_lots_seller = [
    { ...lot, id: keyFor(73000) },
    {
      ...lot,
      id: keyFor(73001),
      title: "Boekenkast",
      freight_cents_per_unit: null,
      evidence_verified_count: 0,
      certificate_expires_at: "2020-02-01T00:00:00Z",
    },
  ];
  return {
    user_roles: [{ user_id: person, role: "seller" }],
    seller_commerce_identities: identities,
    seller_ad_campaigns,
    offer_inventory_snapshots,
    seller_ad_quality_metrics,
    seller_reel_entitlements,
    sourcing_lots_seller,
  };
}
