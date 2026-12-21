import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import {
  person,
  alt,
  records,
} from "../../../scripts/commerce-integration/route-fixture/register.mjs";
import { reportSample } from "../../../scripts/commerce-integration/route-fixture/account-report.mjs";
import {
  readSellerReport,
  campaignReport,
  pickLots,
  lotShape,
  adShape,
  planShape,
  entitlement,
  projectAd,
  projectLot,
} from "../src/lib/catalog/merchant-reports";
import { collect } from "../src/lib/catalog/workspace-access";
const instant = Date.parse("2026-12-20T14:00:00Z");
function fixture(n = 3) {
  const host = "http://127.0.0.1:4148";
  const f = {
    tables: reportSample(n),
    cap: 7,
    actor: person,
    reads: [] as string[],
    switch: "",
    fail: "",
  };
  const db = createClient<Database>(host, "test", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const u = new URL(String(url)),
          p = u.searchParams,
          k = u.pathname.split("/").pop()!;
        assert.equal(u.origin, host);
        assert.equal(init?.method, "GET");
        f.reads.push(k);
        if (k === f.switch) f.actor = alt;
        if (k === f.fail) return Response.json({ message: "private" }, { status: 403 });
        const { data, count, start } = records(f, k, p);
        return Response.json(data, {
          headers: {
            "content-range": data.length
              ? `${start}-${start + data.length - 1}/${count}`
              : "*/" + count,
          },
        });
      },
    },
  });
  db.auth.getUser = async () => ({ data: { user: { id: f.actor } }, error: null }) as never;
  const ads = () =>
    readSellerReport(db, person, async (auth) => {
      const rows = await collect(
        (a, b) =>
          db
            .from("seller_ad_campaigns")
            .select("id", { count: "exact" })
            .eq("seller_id", auth.user.id)
            .order("id")
            .range(a, b),
        adShape,
        (c) => c.id,
      );
      return campaignReport(db, auth.user.id, rows, instant);
    });
  return { f, db, ads };
}
test("campaigns reconcile active commercial identities, exact offers and metrics without substituting a published quantity", async () => {
  const { f, ads } = fixture(104);
  const items = await ads();
  assert.equal(items.length, 104);
  assert.equal(items[0].stock?.free, 0);
  assert.equal(items[0].score?.eligible, false);
  assert.equal(items[0].score?.total, 73.04);
  assert.equal(items[1].stock?.free, 4);
  assert.equal(items[1].stock?.pack, 3);
  assert.equal(items[1].score?.eligible, true);
  assert.equal(items[1].score?.canServe, false);
  assert.deepEqual(items[1].score?.unproven, ["quality", "sales", "returns"]);
  assert.equal(items[2].score?.eligible, false);
  assert.equal(f.reads.filter((r) => r === "seller_ad_campaigns").length, 15);
  f.tables.seller_commerce_identities[0].active = false;
  await assert.rejects(ads());
});
test("no active shop or owner, bad binding, stale account and failed reads never produce a campaign preview", async () => {
  for (const kind of ["user", "seller", "link", "role", "changed", "failed"]) {
    const { f, ads } = fixture(),
      t = f.tables;
    if (kind === "user") f.actor = alt;
    if (kind === "seller") t.seller_ad_campaigns[1].commerce_seller_id = "unassigned";
    if (kind === "link") t.offer_inventory_snapshots[0].product_id = "unrelated";
    if (kind === "role") t.user_roles = [];
    if (kind === "changed") f.switch = "seller_ad_quality_metrics";
    if (kind === "failed") f.fail = "offer_inventory_snapshots";
    await assert.rejects(ads());
  }
});
test("a missing exact offer, overlapping identities or unproven numbers stay unavailable", async () => {
  const { f } = fixture(),
    t = f.tables;
  const c = adShape.parse(t.seller_ad_campaigns[0]);
  assert.equal(projectAd(c, null, null, instant).score, null);
  for (const patch of [
    { seller_id: alt },
    { commerce_seller_id: "West" },
    { reserved_quantity: 6 },
    { product_id: "other" },
  ]) {
    assert.throws(() =>
      projectAd(c, { ...t.offer_inventory_snapshots[0], ...patch }, null, instant),
    );
  }
  assert.throws(() =>
    projectAd(c, t.offer_inventory_snapshots[0], t.seller_ad_quality_metrics[1], instant),
  );
  assert.throws(() => adShape.parse({ ...c, currency: "USD" }));
});
test("lot estimates distinguish omissions and losses from evidence, drop expired lots and strip supplier-only columns", () => {
  const rows = reportSample().sourcing_lots_seller.map((r: unknown) => lotShape.parse(r));
  const result = pickLots(rows, instant);
  assert.equal(result.length, 2);
  assert.doesNotMatch(JSON.stringify(result), /never|supplier_code|private|@/);
  assert.equal(result[0].estimate.profitCentsPerUnit, -100);
  assert.equal(result[0].evidence, true);
  assert.equal(result[1].estimate.readyForSeller, false);
  assert.equal(result[1].estimate.profitCentsPerUnit, null);
  assert.equal(result[1].evidence, false);
  const row = rows[0];
  assert.equal(
    pickLots([{ ...row, valid_until: new Date(instant).toISOString() }], instant).length,
    0,
  );
  assert.equal(projectLot({ ...row, certificate_expires_at: null }, instant).evidence, false);
  assert.equal(projectLot({ ...row, evidence_total_count: 2 }, instant).evidence, false);
  for (const patch of [
    { currency: null },
    { currency: "USD" },
    { moq: 0 },
    { title: "contact@example.invalid" },
    { lead_time_days: -1 },
    { evidence_verified_count: 2 },
    { duty_cents_per_unit: 0.5 },
  ])
    assert.throws(() => lotShape.parse({ ...row, ...patch }));
});
test("a subscription reading is distinct from an error, a foreign quota or a future window", () => {
  const plan = planShape.parse(reportSample().seller_reel_entitlements[0]);
  assert.equal(entitlement(person, [], instant), null);
  assert.equal(entitlement(person, [plan], instant)?.remainingBatches, 8);
  assert.throws(() => entitlement(alt, [plan], instant));
  assert.throws(() => entitlement(person, [plan, plan], instant));
  assert.throws(() => entitlement(person, [{ ...plan, plan_code: "vip_plus" }], instant));
  assert.equal(entitlement(person, [{ ...plan, active: false }], instant)?.remaining, 0);
  assert.equal(
    entitlement(person, [{ ...plan, current_period_start: "2028-01-01T10:00:00Z" }], instant)
      ?.active,
    false,
  );
});
