import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { SOURCING_ORDER_ENABLED, estimateSourcingLot } from "../src/lib/sourcing/estimate";

const migration = readFileSync(
  new URL("../supabase/migrations/20261217240000_borvat_sourcing_ready_stock.sql", import.meta.url),
  "utf8",
);
const route = readFileSync(
  new URL("../src/routes/_authenticated/seller.sourcing.tsx", import.meta.url),
  "utf8",
);

const complete = {
  unitPriceCents: 1000,
  freightCentsPerUnit: 200,
  dutyCentsPerUnit: 50,
  insuranceCentsPerUnit: 10,
  handlingCentsPerUnit: 40,
  warehousingCentsPerUnit: 30,
  platformFeeCentsPerUnit: 100,
  paymentFeeCentsPerUnit: 50,
  targetSalePriceCents: 2000,
  moq: 24,
  readyStockQuantity: 100,
  certificateStatus: "verified",
};

test("complete inputs produce landed cost and profit estimate", () => {
  const estimate = estimateSourcingLot(complete);
  assert.equal(estimate.proven, true);
  assert.equal(estimate.landedCostCents, 1330);
  assert.equal(estimate.profitCentsPerUnit, 520);
  assert.equal(estimate.marginPercent, 26);
  assert.equal(estimate.readyForSeller, true);
  assert.equal(estimate.canOrder, false);
});

test("missing cost is غير مثبت, never assumed zero", () => {
  const estimate = estimateSourcingLot({ ...complete, freightCentsPerUnit: null });
  assert.equal(estimate.proven, false);
  assert.equal(estimate.label, "غير مثبت");
  assert.deepEqual(estimate.missing, ["freight"]);
  assert.equal(estimate.landedCostCents, null);
  assert.equal(estimate.profitCentsPerUnit, null);
});

test("explicit confirmed zero counts and below-MOQ stock is not ready", () => {
  const zero = estimateSourcingLot({ ...complete, dutyCentsPerUnit: 0 });
  assert.equal(zero.proven, true);
  const low = estimateSourcingLot({ ...complete, readyStockQuantity: 10 });
  assert.equal(low.readyForSeller, false);
  assert.ok(low.reasons.includes("ready_stock_below_moq"));
});

test("migration keeps supplier/evidence private and seller interest isolated", () => {
  assert.ok(migration.includes("supplier_contact_private"));
  assert.ok(migration.includes("reference_private"));
  assert.ok(migration.includes("sourcing_lots_seller"));
  assert.ok(migration.includes("security_barrier = true"));
  assert.ok(migration.includes("seller_id = auth.uid()"));
  assert.ok(migration.includes("sourcing_admin_only"));
  assert.ok(migration.includes("approved_paused"));
  const view = migration.slice(
    migration.indexOf("create or replace view public.sourcing_lots_seller"),
    migration.indexOf("revoke all on public.sourcing_lots_seller"),
  );
  for (const forbidden of [
    "supplier_name_private",
    "supplier_contact_private",
    "reference_private",
    "issuer_private",
    "evidence_ref_private",
  ]) {
    assert.ok(!view.includes(forbidden), forbidden);
  }
  for (const forbidden of ["stripe", "checkout", "charge", "reservation_status"]) {
    assert.ok(!migration.toLowerCase().includes(forbidden), forbidden);
  }
});

test("seller page is anonymised, estimate-labelled and order-disabled", () => {
  assert.ok(route.includes('from("sourcing_lots_seller")'));
  assert.ok(route.includes("غير مثبت"));
  assert.ok(route.includes("MOQ"));
  assert.ok(route.includes("disabled"));
  assert.equal(SOURCING_ORDER_ENABLED, false);
  for (const forbidden of ["supplier_contact", "reference_private", "stripe", "checkout"]) {
    assert.ok(!route.toLowerCase().includes(forbidden), forbidden);
  }
});
