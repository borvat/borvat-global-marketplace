// Exercise the real form contract against memory-only PostgreSQL.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import {
  loadIntake,
  saveLegal,
  submitIntake,
  reopenIntake,
  saveApplication,
  identityForm,
  applicationForm,
  reviewEligibility,
} from "../../../apps/marketplace/src/lib/seller-intake.ts";

import {
  reviewQueue,
  inspectApplication,
  recordReview,
} from "../../../apps/marketplace/src/lib/seller-review.ts";
const reviewCandidate = () =>
  reviewed(
    "./review-seller-application-v2.sql",
    "a2318d88b24862e4a3a4352fec92708361287131987c1d04f5b30f1db5ddec99",
  );
const pkg = process.env.PGLITE_PACKAGE_DIR;
assert.ok(pkg, "Local PGlite package required");
const meta = JSON.parse(readFileSync(resolve(pkg, "package.json"), "utf8"));
assert.equal(meta.name, "@electric-sql/pglite");
assert.equal(meta.version, "0.6.3");
const { PGlite } = await import(pathToFileURL(resolve(pkg, "dist/index.js")));
const base = "../../../apps/marketplace/supabase/migrations/";
function reviewed(path, digest, lines) {
  const content = readFileSync(new URL(path, import.meta.url), "utf8");
  assert.equal(
    createHash("sha256").update(content).digest("hex"),
    digest,
    "unreviewed SQL " + path,
  );
  return lines
    ? lines
        .map(([first, last]) =>
          content
            .split("\n")
            .slice(first - 1, last)
            .join("\n"),
        )
        .join("\n")
    : content;
}
const source = [
  reviewed(
    base + "20260723201307_cac97cc5-42fc-46aa-a4b6-247da16af185.sql",
    "a896eb7fa5f4343e820c783a37fcff5fccdf3a5703c016683bfc12d992acc45e",
    [[50, 63]],
  ),
  reviewed(
    base + "20260726222113_03979829-84cc-4227-9acc-4af87c59d72b.sql",
    "fe151e1b92bcd176c0960a5ca520e18c22002a0f17f0ba08224cf58171ed56ed",
    [
      [9, 93],
      [159, 292],
      [345, 358],
      [363, 373],
      [380, 381],
      [387, 521],
      [672, 673],
      [675, 679],
      [685, 687],
    ],
  ),
  reviewed(
    base + "20260726223934_b6bb2a1f-81c4-4caa-805e-e393855e033f.sql",
    "a29ecd30b5669edbce65f9e6c3192e8f066f4dc4cde873b388c81277d92fab28",
    [
      [33, 236],
      [254, 340],
      [663, 665],
      [668, 669],
      [675, 676],
    ],
  ),
  reviewed(
    base + "20260727192557_5a366cf7-0a1e-4c7a-8235-c171a29b34d8.sql",
    "52de318ccb9e62e7a0a01a9828194e0ff8da1b5006e5dc2c4d068a155dcf066b",
    [[3, 302]],
  ),
  reviewed(
    base + "20261217250000_borvat_first_merchant_approval_gate.sql",
    "5e9a7ff2c6f9bbd1c208f148bfee18c1bd1dc881e48e318589a67354c3ea3458",
    [[97, 183]],
  ),
];
const reopenCandidate = reviewed(
  "./seller-reopen-application-v1.sql",
  "fc3c5feeb8d7e29703e3ae617a987e70b78d4f11f861f9935ce64cc85270bda1",
);
const candidate = reviewed(
  "./seller-request-market-review-v1.sql",
  "520d9d2cfb77fafea6aa313411ddfc05564beb778b53185f772394839df05c7c",
);
const id = (n) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [member, outsider, reviewer, self, inactive] = [1, 2, 3, 4, 5].map(id);
const markets = [
  ["NL", "00123456", "NL000000000B00"],
  ["BE", "0123456789", "BE0123456789"],
  ["FR", "012345678", "FR00012345678"],
  ["DE", "Köln HRB 00123", "DE012345678"],
].map(([country, register, vat], i) => ({
  country,
  register,
  vat,
  company: id(100 + i),
  store: i === 3 ? null : id(200 + i),
}));
const fixture = `
 create role anon;
 create role authenticated;
 create role service_role bypassrls;
 create role sandbox_exec;
 create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('fixture.uid',true),'')::uuid $$;
 create function auth.role() returns text language sql stable as $$
 select current_setting('fixture.role',true) $$;
 grant usage on schema auth to anon,authenticated,service_role;
 create type public.app_role as enum('seller','admin','seller_verification_reviewer');
 create table public.user_roles(user_id uuid,role public.app_role);
 create table public.companies(id uuid primary key,name text);
 create table public.company_members(company_id uuid,user_id uuid,status text);
 create table public.merchant_stores(id uuid primary key,company_id uuid,display_name text);
 insert into auth.users values ('${member}'),('${outsider}'),('${reviewer}'),('${self}'),('${inactive}');
 insert into public.user_roles values ('${reviewer}','seller_verification_reviewer'),('${self}','admin');
 ${markets
   .map(
     (m) => `
 insert into public.companies values ('${m.company}','Test ${m.country}');
 insert into public.company_members values ('${m.company}','${member}','active'),('${m.company}','${self}','active'),('${m.company}','${inactive}','inactive');
 ${m.store ? `insert into public.merchant_stores values ('${m.store}','${m.company}','Test');` : ""}
 `,
   )
   .join("\n")}
`;
const method = "seller_request_market_review_v1";
const names = new Set([
  "review_seller_application_v2",
  "seller_reopen_application_v1",
  method,
  "seller_get_legal_identity",
  "seller_get_application",
  "seller_upsert_legal_identifier",
  "seller_upsert_legal_identity",
  "seller_upsert_application",
  "seller_submit_application",
]);
test("member application and independent review, isolated in-memory PostgreSQL", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const one = async (q, values) => (await db.query(q, values)).rows[0];
  const actor = async (uid = member, role = "authenticated") => {
    assert.ok([member, outsider, reviewer, self, inactive].includes(uid));
    assert.ok(["authenticated", "anon", "service_role"].includes(role));
    await db.exec(
      `reset role; set role ${role};set fixture.uid='${uid}';set fixture.role='${role}';`,
    );
  };
  const admin = (app, action, reason = null) =>
    one("select public.admin_review_seller_application($1,$2,$3) as data", [
      app.id,
      action,
      reason,
    ]).then((r) => r.data);
  const api = {
    actor: async () => (await one("select auth.uid() as actor")).actor,
    call: async (op, args) => {
      // Match the database JSON wire representation including microseconds.
      // A JS Date from the driver would drop precision before the comparison.
      if (op === "admin_list_seller_applications")
        return (
          await db.query(
            "select to_jsonb(q) as data from public.admin_list_seller_applications($1,$2,$3) q",
            [args.p_status, args.p_limit, args.p_offset],
          )
        ).rows.map((r) => r.data);
      assert.ok(names.has(op));
      const fields = Object.keys(args);
      assert.ok(fields.every((k) => /^p_[a-z0-9_]+$/.test(k)));
      const params = fields.map((k, i) => `${k} => $${i + 1}`).join(",");
      return (
        await one(`select public.${op}(${params}) as data`, Object.values(args))
      ).data;
    },
  };
  const request = (s) => ({
    p_company_id: s.company,
    p_application_id: s.app.id,
    p_store_id: s.app.store_id,
    p_application_updated_at: s.app.updated_at,
    p_identity: s.legal,
  });
  const open = (m) => loadIntake(api, member, m.company);
  await db.exec(fixture);
  for (const sql of source) await db.exec(sql);
  // The reviewer helper was subsequently made internal. Do not copy the
  // historical client grant into the synthetic fixture.
  await db.exec(
    "revoke execute on function public.m1v1da_require_reviewer() from authenticated,service_role",
  );
  await actor();
  const drafts = [];
  for (const m of markets)
    await t.test(
      "save and reread the unmodified member contracts for " + m.country,
      async () => {
        const initial = await open(m);
        assert.equal(initial.app, null);
        const legal = await saveLegal(api, initial, {
          ...identityForm(initial.legal),
          legal_name: "Test " + m.country,
          registration_country: m.country,
          legal_entity_type: "private_limited",
          address_line1: "Teststraat 1",
          address_line2: "Unit 3",
          city: "Teststad",
          postal_code: "1000 AA",
          address_country: m.country,
          register: m.register,
          vat: m.vat,
          region: "Test",
          business_phone: "+31000000000",
          website_url: "https://example.invalid",
        });
        const s = await saveApplication(
          api,
          legal,
          {
            ...applicationForm(null),
            contact_name: "Test team",
            contact_email: "test@example.invalid",
            categories: "Wonen, Tuin, Wonen",
            expected_monthly_orders: "0",
          },
          m.store,
        );
        assert.equal(s.app.status, "draft");
        assert.equal(s.app.expected_monthly_orders, 0);
        assert.equal(s.legal.identifiers.length, 2);
        assert.equal(s.legal.business_phone, "+31000000000");
        assert.equal(reviewEligibility(s), null);
        assert.deepEqual(await open(m), s);
        drafts.push(s);
      },
    );
  if (drafts.length !== 4) throw Error("draft setup failed");
  const [nl, be, fr, de] = drafts;
  await t.test(
    "a missing service keeps the non-NL draft, no fallback to the Dutch gate",
    async () => {
      await assert.rejects(submitIntake(api, be), /unconfirmed/);
      await assert.rejects(
        api.call("seller_submit_application", { p_company_id: be.company }),
        /legal_identifiers_incomplete/,
      );
      assert.deepEqual(await open(markets[1]), be);
    },
  );
  await db.exec("reset role");
  await db.exec(candidate);
  await db.exec(reopenCandidate);
  await db.exec(reviewCandidate());
  await db.exec(
    "revoke execute on function public.admin_review_seller_application(uuid,text,text) from service_role;",
  );
  await actor();
  await t.test(
    "only current members, one shop and one reviewed version",
    async () => {
      for (const denied of [outsider, inactive]) {
        await actor(denied);
        await assert.rejects(api.call(method, request(fr)), /not_authorised/);
      }
      for (const role of ["anon", "service_role"]) {
        await actor(member, role);
        await assert.rejects(
          api.call(method, request(fr)),
          /permission denied/,
        );
      }
      await actor();
      await assert.rejects(
        one("select * from public.company_legal_identifiers"),
        /permission denied/,
      );
      for (const patch of [
        { p_company_id: be.company },
        { p_store_id: be.app.store_id },
        { p_store_id: null },
        { p_application_id: be.app.id },
        { p_application_updated_at: "2020-01-01T10:00:00.001001Z" },
        { p_application_updated_at: null },
        { p_identity: null },
        { p_identity: { ...fr.legal, business_phone: null } },
        { p_identity: { ...fr.legal, identifiers: [] } },
      ]) {
        await assert.rejects(
          api.call(method, { ...request(fr), ...patch }),
          /changed/,
        );
      }
      await assert.rejects(
        api.call(method, request(nl)),
        /legal_identity_incomplete/,
      );
      assert.deepEqual(await open(markets[2]), fr);
    },
  );
  await t.test(
    "reject wrong or missing registration, country, VAT match and rejected identifiers",
    async () => {
      for (const [type, country, value] of [
        ["company_registration", "FR", "12345678901234"],
        ["vat", "FR", "FR00012345679"],
        ["vat", "DE", "DE000000001"],
        ["kvk", "FR", "12345678"],
      ]) {
        await db.exec("begin");
        try {
          await api.call("seller_upsert_legal_identifier", {
            p_company_id: fr.company,
            p_country_code: country,
            p_identifier_type: type,
            p_display_value: value,
          });
          const wrong = await open(markets[2]);
          await assert.rejects(
            api.call(method, request(wrong)),
            /identifiers_incomplete|identifier_format/,
          );
          assert.equal(wrong.app.status, "draft");
        } finally {
          await db.exec("rollback");
        }
      }
      await db.exec(
        `begin;reset role;set local borvat.m1v1c_admin_action='on';update public.company_legal_identifiers set verification_status='rejected' where company_id='${be.company}' and identifier_type='vat';set role authenticated;`,
      );
      try {
        const rejected = await open(markets[1]);
        assert.equal(reviewEligibility(rejected), "vat");
        await assert.rejects(
          api.call(method, request(rejected)),
          /legal_identifiers_incomplete/,
        );
      } finally {
        await db.exec("rollback");
      }
    },
  );
  await t.test(
    "roll back submission including both audit records",
    async () => {
      await db.exec("begin");
      try {
        const submitted = await submitIntake(api, de);
        assert.equal(submitted.app.status, "submitted");
        await db.exec("reset role");
        const audit = await one(
          "select count(*)::int as n from public.seller_verification_events where company_id=$1 and event_type='submitted'",
          [de.company],
        );
        assert.equal(audit.n, 1);
      } finally {
        await db.exec("rollback");
      }
      assert.deepEqual(await open(markets[3]), de);
    },
  );
  await t.test(
    "original NL RPC and proposed gates submit once, with no role or self-approval",
    async () => {
      for (const s of drafts) {
        const r = await submitIntake(api, s);
        assert.equal(r.app.status, "submitted");
        assert.equal(
          r.app.history.filter((h) => h.event_type === "submitted").length,
          1,
        );
        assert.ok(
          r.legal.identifiers.every(
            (x) => x.verification_status === "unverified",
          ),
        );
        await assert.rejects(submitIntake(api, s), /stale/);
        await assert.rejects(
          admin(r.app, "approve"),
          /not_verification_reviewer/,
        );
        await actor(self);
        await assert.rejects(
          admin(r.app, "start_review"),
          /self_review_forbidden/,
        );
        await actor();
      }
      await db.exec("reset role");
      assert.equal(
        (
          await one(
            "select count(*)::int as n from public.user_roles where role='seller'",
          )
        ).n,
        0,
      );
      assert.equal(
        (
          await one(
            "select count(*)::int as n from public.seller_verification_events where event_type='submitted'",
          )
        ).n,
        4,
      );
      await actor();
    },
  );
  await t.test(
    "seller can reopen a rejection, including a legacy half-reopened application, without erasing the refusal",
    async () => {
      await actor(reviewer);
      await admin(be.app, "start_review");
      await admin(be.app, "reject", "Correct registration");
      await actor();
      const rejected = await open(markets[1]);
      assert.equal(rejected.legal.verification_status, "rejected");
      await assert.rejects(
        saveApplication(
          api,
          rejected,
          applicationForm(rejected.app),
          be.app.store_id,
        ),
        /locked/,
      );
      await actor(outsider);
      await assert.rejects(
        api.call("seller_reopen_application_v1", request(rejected)),
        /not_authorised/,
      );
      await actor();
      await assert.rejects(
        api.call("seller_reopen_application_v1", {
          ...request(rejected),
          p_store_id: null,
        }),
        /application_changed/,
      );
      await db.exec("begin");
      try {
        const reopened = await reopenIntake(api, rejected);
        assert.equal(reopened.app.status, "draft");
        assert.equal(reopened.legal.verification_status, "draft");
        assert.equal(reopened.legal.editable, true);
        assert.equal(reopened.app.rejection_reason, "Correct registration");
        assert.equal(
          reopened.app.history.filter((e) => e.event_type === "reopened")
            .length,
          1,
        );
        await assert.rejects(reopenIntake(api, reopened), /locked/);
      } finally {
        await db.exec("rollback");
      }
      await api.call("seller_upsert_application", { p_company_id: be.company });
      const partial = await open(markets[1]);
      assert.equal(partial.app.status, "draft");
      assert.equal(partial.legal.verification_status, "rejected");
      const repaired = await reopenIntake(api, partial);
      assert.equal(
        repaired.app.history.filter((e) => e.event_type === "reopened").length,
        1,
      );
      assert.equal(repaired.legal.verification_status, "draft");
      const edited = await saveLegal(api, repaired, {
        ...identityForm(repaired.legal),
        address_line2: "Unit 5",
      });
      assert.equal(edited.legal.address_line2, "Unit 5");
      const resubmitted = await submitIntake(api, edited);
      assert.equal(resubmitted.app.status, "submitted");
      await assert.rejects(
        api.call("seller_reopen_application_v1", request(resubmitted)),
        /application_changed/,
      );
    },
  );
  await t.test(
    "independent reviewer can ask for corrections and review the resubmitted facts",
    async () => {
      await actor(reviewer);
      await admin(fr.app, "request_information", "Check address");
      await actor();
      const current = await open(markets[2]);
      assert.equal(current.app.status, "information_required");
      assert.equal(current.app.information_required_reason, "Check address");
      const fixed = await saveLegal(api, current, {
        ...identityForm(current.legal),
        city: "Nieuwe stad",
      });
      assert.equal(fixed.legal.address_line2, "Unit 3");
      assert.equal(fixed.legal.business_phone, "+31000000000");
      const submitted = await submitIntake(api, fixed);
      assert.equal(submitted.app.status, "submitted");
      await actor(reviewer);
      await assert.rejects(admin(fr.app, "approve"), /invalid_transition/);
      await admin(fr.app, "start_review");
      await admin(fr.app, "approve");
      await actor();
      const approved = await open(markets[2]);
      assert.equal(approved.app.status, "approved");
      assert.equal(approved.legal.editable, false);
      await assert.rejects(
        saveLegal(api, approved, identityForm(approved.legal)),
        /locked/,
      );
    },
  );
  await t.test(
    "reviewer reads one submitted business, no private profile, member or support fields",
    async () => {
      await actor(reviewer);
      const q = await reviewQueue(api, reviewer, "submitted", 0);
      assert.equal(q.rows.length, 3);
      const selected = q.rows.find((r) => r.company_id === de.company);
      const packet = await inspectApplication(api, reviewer, selected);
      assert.equal(packet.facts.identifiers.length, 2);
      assert.equal(packet.facts.address_line2, "Unit 3");
      const args = {
        p_application_id: packet.application_id,
        p_company_id: packet.company_id,
        p_application_updated_at: packet.updated_at,
        p_action: "inspect",
        p_confirmed: false,
        p_reason: null,
        p_expected_facts: null,
      };
      const method = "review_seller_application_v2";
      const raw = await api.call(method, args);
      assert.doesNotMatch(
        JSON.stringify(raw),
        /email|phone|website_url|actor_user_id|private@example|reviewer_note|contact_name/,
      );
      await actor(self);
      await assert.rejects(
        api.call(method, args),
        /independent_reviewer_required/,
      );
      await actor(outsider);
      await assert.rejects(api.call(method, args), /not_verification_reviewer/);
      await actor(reviewer, "service_role");
      await assert.rejects(api.call(method, args), /permission denied/);
      await actor(reviewer);
      const approval = {
        ...args,
        p_confirmed: true,
        p_action: "start_review",
        p_expected_facts: packet.facts,
      };
      await assert.rejects(
        api.call(method, { ...approval, p_confirmed: false }),
        /review_changed/,
      );
      await assert.rejects(
        api.call(method, {
          ...approval,
          p_expected_facts: { ...packet.facts, city: "Other" },
        }),
        /review_changed/,
      );
      await assert.rejects(
        api.call(method, { ...approval, p_company_id: nl.company }),
        /application_changed/,
      );
      await assert.rejects(
        api.call(method, { ...approval, p_action: "approve" }),
        /invalid_transition|registration_review_required/,
      );
      const outcome = await recordReview(api, packet, "start_review", "", true);
      assert.equal(outcome.status, "under_review");
      await assert.rejects(api.call(method, approval), /application_changed/);
      await assert.rejects(recordReview(api, packet, "start_review", "", true));
    },
  );
  await t.test(
    "reviewer acknowledgements are bound to an event including decline, correction, suspension and reinstatement",
    async () => {
      await actor(reviewer);
      async function decide(company, filter, action, reason, target) {
        const q = await reviewQueue(api, reviewer, filter, 0);
        const packet = await inspectApplication(
          api,
          reviewer,
          q.rows.find((r) => r.company_id === company),
        );
        const ack = await recordReview(api, packet, action, reason, true);
        assert.equal(ack.status, target);
        assert.equal(ack.company_id, company);
        assert.ok(ack.event_id);
      }
      await decide(
        de.company,
        "under_review",
        "reject",
        "Corrigeer het adres.",
        "rejected",
      );
      await decide(
        be.company,
        "submitted",
        "request_information",
        "Controleer het adres.",
        "information_required",
      );
      await decide(nl.company, "submitted", "start_review", "", "under_review");
      await decide(nl.company, "under_review", "approve", "", "approved");
      await decide(
        nl.company,
        "approved",
        "suspend",
        "Controle van bedrijfsgegevens.",
        "suspended",
      );
      await decide(
        nl.company,
        "suspended",
        "reinstate",
        "Bedrijfsgegevens gecontroleerd.",
        "approved",
      );
      await actor();
      assert.equal((await open(markets[3])).app.status, "rejected");
      assert.equal(
        (await open(markets[1])).app.information_required_reason,
        "Controleer het adres.",
      );
      const active = await open(markets[0]);
      assert.equal(active.legal.verification_status, "approved");
      assert.equal(active.app.status, "approved");
    },
  );
});
