import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import {
  reviewEligibility,
  validateIdentity,
  intakeProfile,
  identityForm,
  registrationType,
  loadIntake,
  saveLegal,
  submitIntake,
  saveApplication,
  applicationForm,
  type IntakeSource,
} from "../src/lib/seller-intake";

const company = "a0000000-0000-4000-8000-000000000001";
const actor = "a0000000-0000-4000-8000-000000000002";
const other = "b0000000-0000-4000-8000-000000000003";
const store = "b0000000-0000-4000-8000-000000000004";
const time = "2026-12-01T10:00:00.123456Z";
const ids = { NL: "00123456", BE: "0123456789", FR: "012345678", DE: "Bonn HRB 00123" };
const vat = { NL: "NL000000000B00", BE: "BE0123456789", FR: "FR00012345678", DE: "DE012345678" };
type Country = keyof typeof ids;
function example(c: Country = "NL") {
  return {
    company_id: company,
    legal_name: "Test onderneming",
    registration_country: c,
    legal_entity_type: "private_limited",
    address_line1: "Voorbeeldstraat 1",
    address_line2: "Unit 3",
    city: "Teststad",
    region: "Noord",
    postal_code: "1000 AA",
    address_country: c,
    business_email: "team@example.invalid",
    business_phone: "+31000000000",
    website_url: "https://example.invalid",
    verification_status: "draft",
    editable: true,
    identifiers: [
      {
        id: actor,
        type: c === "NL" ? "kvk" : "company_registration",
        country: c,
        status: "active",
        verification_status: "unverified",
        display_value: ids[c],
      },
      {
        id: other,
        type: "vat",
        country: c,
        status: "active",
        verification_status: "unverified",
        display_value: vat[c],
      },
    ],
  };
}
const application = {
  id: actor,
  company_id: company,
  store_id: store,
  status: "draft",
  contact_name: "Test persoon",
  contact_email: "team@example.invalid",
  contact_phone: null,
  intended_categories: ["Wonen"],
  expected_monthly_orders: 25,
  business_summary: "Lampen",
  seller_note: null,
  updated_at: time,
  history: [],
};
function fixture(c: Country = "NL") {
  const state = {
    legal: example(c),
    app: { ...application },
    actor,
    failure: "",
    lost: "",
    wrong: false,
  };
  const log: { method: string; args: Record<string, unknown> }[] = [];
  const api: IntakeSource = {
    actor: async () => state.actor,
    call: async (method, args) => {
      log.push({ method, args });
      assert.equal(args.p_company_id, company);
      const fields = Object.fromEntries(Object.entries(args).map(([k, v]) => [k.substring(2), v]));
      if (method === state.failure) throw Error("private diagnostic");
      if (method === "seller_get_legal_identity") return structuredClone(state.legal);
      if (method === "seller_get_application") return structuredClone(state.app);
      if (method === "seller_upsert_legal_identity") {
        Object.assign(state.legal, fields);
      } else if (method === "seller_upsert_legal_identifier") {
        const old = state.legal.identifiers.find((i) => i.type === args.p_identifier_type);
        if (!old) throw Error("missing fixture identifier");
        old.display_value = String(args.p_display_value);
      } else if (method === "seller_upsert_application") {
        Object.assign(state.app, fields);
      } else if (
        method === "seller_submit_application" ||
        method === "seller_request_market_review_v1"
      ) {
        state.app.status = "submitted";
        state.legal.verification_status = "submitted";
        state.legal.editable = false;
      } else throw Error("unknown call");
      if (method === state.lost) throw Error("private diagnostic after write");
      if (state.wrong) return { company_id: other };
      return structuredClone(method.includes("legal") ? state.legal : state.app);
    },
  };
  const open = () => loadIntake(api, actor, company);
  const changes = () => log.filter((r) => !r.method.includes("_get_"));
  return { state, log, api, open, changes };
}
test("a company link must not silently publish an account name or default to a different company", () => {
  const file = readFileSync(new URL("../src/hooks/useSellerData.ts", import.meta.url), "utf8");
  const creating = file.slice(
    file.indexOf("export function useCreateSellerCompany("),
    file.indexOf("export function useSellerWorkspaces("),
  );
  assert.match(creating, /owner_user_id: user.id/);
  assert.doesNotMatch(creating, /seller_shop_name|profiles|publicSellerName|savePublicName/);
  assert.match(file, /savePublicName/);
  assert.doesNotMatch(file, /window\.localStorage/);
});
test("four distinct registers, no forced Dutch KvK outside NL, preserve leading zeros", async () => {
  for (const c of Object.keys(ids) as Country[]) {
    const f = fixture(c);
    const snapshot = await f.open();
    assert.equal(registrationType(c), c === "NL" ? "kvk" : "company_registration");
    const v = identityForm(snapshot.legal);
    assert.equal(v.register, ids[c]);
    assert.equal(v.vat, vat[c]);
    assert.equal(validateIdentity(v), null);
    assert.equal(reviewEligibility(snapshot), null);
    assert.ok(intakeProfile(c).label);
  }
  const draft = identityForm((await fixture().open()).legal);
  for (const [country, register] of [
    ["NL", "1234567"],
    ["FR", "00000000000000"],
    ["BE", "000000000"],
    ["DE", "123"],
    ["US", "00123456"],
  ]) {
    assert.ok(validateIdentity({ ...draft, registration_country: country, register }));
  }
});
test("preserves previously saved phone, URL, region and address additions and avoids unchanged identifier writes", async () => {
  const f = fixture();
  const s = await f.open();
  const changed = await saveLegal(f.api, s, { ...identityForm(s.legal), city: "Andere stad" });
  const write = f.changes();
  assert.equal(write.length, 1);
  assert.equal(write[0].method, "seller_upsert_legal_identity");
  assert.equal(changed.legal.city, "Andere stad");
  for (const key of ["business_phone", "region", "address_line2", "website_url"] as const) {
    assert.equal(write[0].args["p_" + key], example()[key]);
  }
  await saveLegal(f.api, changed, identityForm(changed.legal));
  assert.equal(f.changes().length, 1);
});
test("stop a company switch, locked identity, conflicting values, existing verified IDs or updates to unseen fields before writing", async () => {
  for (const mode of ["company", "actor", "locked", "verified", "duplicate", "stale"]) {
    const f = fixture();
    if (mode === "locked") f.state.legal.editable = false;
    if (mode === "verified") f.state.legal.identifiers[0].verification_status = "verified";
    if (mode === "duplicate")
      f.state.legal.identifiers.push({
        ...f.state.legal.identifiers[0],
        display_value: "11111111",
      });
    const s = await f.open();
    if (mode === "actor") f.state.actor = other;
    if (mode === "company") f.state.legal.company_id = other;
    if (mode === "stale") f.state.legal.business_phone = null as unknown as string;
    await assert.rejects(saveLegal(f.api, s, { ...identityForm(s.legal), register: "00112834" }));
    assert.equal(f.changes().length, 0);
  }
});
test("a failed final step is reported and an explicit retry saves only what is missing", async () => {
  const f = fixture();
  const s = await f.open();
  const draft = { ...identityForm(s.legal), city: "Nieuw", vat: "NL000000001B01" };
  f.state.failure = "seller_upsert_legal_identifier";
  await assert.rejects(saveLegal(f.api, s, draft), /partial/);
  f.state.failure = "";
  f.state.lost = "seller_upsert_legal_identifier";
  const next = await saveLegal(f.api, await f.open(), draft);
  assert.equal(identityForm(next.legal).vat, draft.vat);
  assert.deepEqual(
    f.changes().map((x) => x.method),
    [
      "seller_upsert_legal_identity",
      "seller_upsert_legal_identifier",
      "seller_upsert_legal_identifier",
    ],
  );
});
test("save a seller application for its existing shop only, reject stale or unacknowledged edits", async () => {
  const f = fixture();
  const s = await f.open();
  const v = applicationForm(s.app);
  await assert.rejects(saveApplication(f.api, s, { ...v, expected_monthly_orders: "2.5" }, store));
  await assert.rejects(saveApplication(f.api, s, v, other));
  assert.equal(f.changes().length, 0);
  const next = await saveApplication(
    f.api,
    s,
    { ...v, contact_name: "Test naam", categories: "Wonen, Tuin, Wonen" },
    store,
  );
  assert.equal(next.app?.contact_name, "Test naam");
  assert.deepEqual(next.app?.intended_categories, ["Wonen", "Tuin"]);
  assert.equal(f.changes()[0].args.p_store_id, store);
  await assert.rejects(saveApplication(f.api, s, v, store));
  f.state.app.updated_at = "2026-12-01T10:00:00.123457Z";
  await assert.rejects(submitIntake(f.api, next));
});
test("submit only complete, current saved facts through the intended gate without a silent fallback", async () => {
  for (const c of Object.keys(ids) as Country[]) {
    const f = fixture(c);
    const s = await f.open();
    const method = c === "NL" ? "seller_submit_application" : "seller_request_market_review_v1";
    f.state.failure = method;
    await assert.rejects(submitIntake(f.api, s), /unconfirmed/);
    assert.deepEqual(
      f.changes().map((x) => x.method),
      [method],
    );
    f.state.failure = "";
    f.state.lost = method;
    const accepted = await submitIntake(f.api, s);
    assert.equal(accepted.app?.status, "submitted");
    assert.equal(f.changes().length, 2);
    await assert.rejects(submitIntake(f.api, accepted));
    assert.equal(f.changes().length, 2);
  }
  const f = fixture("FR");
  f.state.legal.identifiers[0].type = "kvk";
  const s = await f.open();
  assert.ok(reviewEligibility(s));
  await assert.rejects(submitIntake(f.api, s));
  assert.equal(f.changes().length, 0);
});
