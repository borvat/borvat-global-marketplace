import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { VIP_PLANS, batchesPerMonth, vipUsage } from "../src/lib/vip/plans";

const migration = readFileSync(
  new URL("../supabase/migrations/20261217220000_borvat_vip_packages.sql", import.meta.url),
  "utf8",
);
const route = readFileSync(
  new URL("../src/routes/_authenticated/seller.vip.tsx", import.meta.url),
  "utf8",
);

test("packages are clear, monotonic and priced as assumptions only", () => {
  assert.deepEqual(
    VIP_PLANS.map((plan) => plan.code),
    ["standard", "vip", "vip_plus"],
  );
  assert.ok(VIP_PLANS[1].monthlyGenerationLimit > VIP_PLANS[0].monthlyGenerationLimit);
  assert.ok(VIP_PLANS[2].monthlyGenerationLimit > VIP_PLANS[1].monthlyGenerationLimit);
  assert.equal(batchesPerMonth(VIP_PLANS[1]), 10);
  assert.equal(batchesPerMonth(VIP_PLANS[2]), 30);
  for (const plan of VIP_PLANS) assert.equal(plan.priceIsAssumption, true);
});

test("display constants match the server catalog seed", () => {
  for (const plan of VIP_PLANS) {
    assert.ok(
      migration.includes(
        `('${plan.code}', '${plan.displayName}', ${plan.monthlyGenerationLimit}, ${plan.displayPriceCents},`,
      ),
      plan.code,
    );
  }
});

test("assignment is service-role only and derives limit from catalog", () => {
  assert.ok(migration.includes("auth.role() <> 'service_role'"));
  assert.ok(migration.includes("v_plan.monthly_generation_limit"));
  assert.ok(
    migration.includes(
      "revoke execute on function public.assign_seller_vip_plan(uuid, text, timestamptz)",
    ),
  );
  assert.ok(migration.includes("vip_plan_limit_mismatch"));
  assert.ok(migration.includes("vip_entitlement_period_expired"));
  assert.ok(migration.includes("price_is_assumption boolean not null default true"));
});

test("usage fails closed on expiry and never goes negative", () => {
  const expired = vipUsage(
    {
      plan_code: "vip",
      tier: "vip",
      monthly_generation_limit: 30,
      generations_used_this_month: 3,
      active: true,
      current_period_end: "2026-12-01T00:00:00Z",
    },
    new Date("2026-12-17T00:00:00Z"),
  );
  assert.equal(expired.expired, true);
  assert.equal(expired.remaining, 0);
  const over = vipUsage({
    plan_code: "vip_plus",
    monthly_generation_limit: 90,
    generations_used_this_month: 120,
    active: true,
  });
  assert.equal(over.remaining, 0);
  assert.equal(vipUsage(null).planCode, "standard");
});

test("seller page is display-only: own row, disabled CTA, no payment", () => {
  assert.ok(route.includes('.eq("seller_id", auth.user.id)'));
  assert.ok(route.includes("disabled"));
  assert.ok(route.includes("غير مثبت"));
  for (const forbidden of ["checkout", "stripe", "payment", "subscribe("]) {
    assert.ok(!route.toLowerCase().includes(forbidden), forbidden);
  }
});
