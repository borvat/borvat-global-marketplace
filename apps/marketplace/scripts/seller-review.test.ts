import assert from "node:assert/strict";
import { test } from "node:test";
import {
  reviewQueue,
  inspectApplication,
  recordReview,
  actionsFor,
  reasonOK,
  type ReviewRow,
  type ReviewAction,
  type ReviewSource,
} from "../src/lib/seller-review";

const id = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const version = "2026-12-01T10:00:00.123456Z";
const next = "2026-12-01T10:00:00.123457Z";
const row: ReviewRow = {
  application_id: id(1),
  company_id: id(2),
  company_name: "Test onderneming",
  legal_name: "Test onderneming",
  registration_country: "NL",
  store_id: null,
  store_name: null,
  status: "submitted",
  legal_status: "submitted",
  updated_at: version,
  submitted_at: version,
};
const actor = id(4);
function fixture() {
  const state = {
    actor,
    wrong: false,
    empty: false,
    fail: false,
    queue: Array.from({ length: 50 }, (_, i) => ({ ...row, application_id: id(i + 1) })),
    details: {
      ...row,
      expected_monthly_orders: 10,
      intended_categories: ["Wonen"],
      business_summary: "Lampen",
      seller_note: null,
      history: [
        {
          event_type: "submitted",
          occurred_at: version,
          actor_role: "seller",
          to_status: "submitted",
        },
      ],
      facts: {
        registration_country: "NL",
        legal_entity_type: "private_limited",
        legal_name: "Test onderneming",
        address_line1: "Teststraat",
        address_line2: null,
        postal_code: "1000 AA",
        city: "Teststad",
        region: null,
        address_country: "NL",
        verification_status: "submitted",
        identifiers: [
          {
            id: id(11),
            type: "kvk",
            country: "NL",
            display_value: "00123456",
            verification_status: "unverified",
            status: "active",
          },
          {
            id: id(12),
            type: "vat",
            country: "NL",
            display_value: "NL000000000B00",
            verification_status: "unverified",
            status: "active",
          },
        ],
      },
      updated_at: version,
    },
  };
  const writes: Record<string, unknown>[] = [];
  const api: ReviewSource = {
    actor: async () => state.actor,
    call: async (method, args) => {
      if (method === "admin_list_seller_applications") {
        const offset = Number(args.p_offset);
        assert.equal(args.p_status, "submitted");
        assert.equal(args.p_limit, 21);
        return state.queue.slice(offset, offset + 21);
      }
      assert.equal(method, "review_seller_application_v2");
      if (args.p_action === "inspect") {
        assert.equal(args.p_confirmed, false);
        assert.equal(args.p_application_id, row.application_id);
        if (state.fail) throw Error("private diagnostic");
        return {
          ...structuredClone(state.details),
          contact_email: "private@example.invalid",
          business_phone: "+31000000000",
        };
      }
      writes.push(args);
      if (state.fail) throw Error("private diagnostic");
      if (state.empty) return null;
      return {
        application_id: state.wrong ? id(91) : row.application_id,
        company_id: row.company_id,
        status: "under_review",
        updated_at: next,
        action: "start_review",
        event_id: id(44),
      };
    },
  };
  return { state, api, writes, open: () => inspectApplication(api, actor, row) };
}

test("the queue pages beyond the old cap and rejects off-filter and ambiguous rows", async () => {
  const f = fixture();
  f.state.queue = Array.from({ length: 231 }, (_, i) => ({ ...row, application_id: id(i + 1) }));
  const page = await reviewQueue(f.api, actor, "submitted", 11);
  assert.equal(page.rows.length, 11);
  assert.equal(page.rows[0].application_id, id(221));
  assert.equal(page.more, false);
  assert.equal((await reviewQueue(f.api, actor, "submitted", 0)).more, true);
  f.state.queue[1] = f.state.queue[0];
  await assert.rejects(reviewQueue(f.api, actor, "submitted", 0));
  f.state.queue[1] = { ...row, status: "approved", application_id: id(2) };
  await assert.rejects(reviewQueue(f.api, actor, "submitted", 0));
  await assert.rejects(reviewQueue(f.api, actor, "submitted", -1));
});
test("match original reviewer transitions, require a reason and keep contacts out of it", () => {
  assert.deepEqual(actionsFor("submitted"), ["start_review", "request_information"]);
  assert.deepEqual(actionsFor("under_review"), ["request_information", "approve", "reject"]);
  assert.deepEqual(actionsFor("information_required"), []);
  assert.deepEqual(actionsFor("rejected"), []);
  assert.deepEqual(actionsFor("approved"), ["suspend"]);
  assert.deepEqual(actionsFor("suspended"), ["start_review", "reinstate"]);
  assert.deepEqual(actionsFor("draft"), []);
  assert.deepEqual(actionsFor("unexpected"), []);
  for (const action of [
    "reject",
    "request_information",
    "suspend",
    "reinstate",
  ] as ReviewAction[]) {
    assert.equal(reasonOK(action, "   "), false);
    assert.equal(reasonOK(action, "Test user@example.invalid"), false);
    assert.equal(reasonOK(action, "Controleer de bedrijfsnaam."), true);
  }
});
test("inspect only the chosen company and trim the response to a private review projection", async () => {
  const f = fixture();
  const shown = await f.open();
  assert.doesNotMatch(JSON.stringify(shown), /private@|3100000/);
  f.state.details.company_id = id(93);
  await assert.rejects(f.open());
  f.state.details.company_id = row.company_id;
  f.state.details.updated_at = next;
  await assert.rejects(f.open());
  f.state.details.updated_at = version;
  f.state.fail = true;
  await assert.rejects(f.open(), (e) => !String(e).includes("private diagnostic"));
});
test("no action on unconfirmed, stale or cross-account review and no wrong transition", async () => {
  for (const mode of ["actor", "stale", "identifier", "action", "unconfirmed", "reason"]) {
    const f = fixture();
    const s = await f.open();
    if (mode === "actor") f.state.actor = id(80);
    if (mode === "stale") f.state.details.updated_at = next;
    if (mode === "identifier") f.state.details.facts.identifiers[0].display_value = "08888888";
    await assert.rejects(
      recordReview(
        f.api,
        s,
        mode === "action" ? "reject" : mode === "reason" ? "request_information" : "start_review",
        "",
        mode !== "unconfirmed",
      ),
    );
    assert.equal(f.writes.length, 0);
  }
});
test("require exact server receipt, touched version, matching actor and no silent retry", async () => {
  for (const mode of ["wrong", "empty", "valid"]) {
    const f = fixture();
    const s = await f.open();
    f.state.wrong = mode === "wrong";
    f.state.empty = mode === "empty";
    const result = recordReview(f.api, s, "start_review", "", true);
    if (mode === "valid") assert.equal((await result).status, "under_review");
    else await assert.rejects(result);
    assert.equal(f.writes.length, 1);
    const [p] = f.writes;
    assert.equal(p.p_application_updated_at, version);
    assert.equal(p.p_confirmed, true);
    assert.deepEqual(p.p_expected_facts, s.facts);
  }
});
