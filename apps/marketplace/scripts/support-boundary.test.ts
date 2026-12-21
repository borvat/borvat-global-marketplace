import test from "node:test";
import { buyerHelpSearch } from "../src/lib/support/buyer-route";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import { supportEnabled } from "../src/lib/support/mode";
import { group, command, decodeDetail, validText, supportRoute } from "../src/lib/support/contract";
import { supportDesk } from "../src/lib/support/service";

function id(n: number) {
  return "86000000-0000-4000-8000-" + String(n).padStart(12, "0");
}
const who = id(1),
  other = id(2),
  company = id(3),
  store = id(4),
  ticket = id(5),
  revision = id(6),
  key = id(7);
const customer = group(who, "buyer"),
  seller = group(who, "seller", { company, store }),
  merchant = group(who, "merchant", { company, store });
const time = "2026-12-05T10:33:42.00011+00:00";
const summary = {
  ticket,
  kind: "order",
  topic: "service",
  language: null,
  pending: true,
  state: "waitingSeller",
  updatedAt: time,
};
const event = {
  channel: "seller",
  platform: true,
  action: "consult",
  prompt: "contents",
  at: time,
  body: null,
};
const task = {
  ...summary,
  revision,
  events: [event],
  source: { title: "Eiken tafel", ref: id(15), quantity: 1, unitCents: 15995 },
  gtin: null,
  actions: ["reply"],
  workspace: null,
};
const text = "Er zitten vier poten in de doos.";
const envelope = (data: unknown) => ({
  status: "ok",
  actor: who,
  as: "seller",
  company,
  store,
  data,
});
function fixture(answer: unknown, users = [who, who], code = 200) {
  const calls: unknown[] = [];
  let checks = 0;
  const db = createClient<Database>("https://catalogue.borvat.invalid", "synthetic", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        assert.equal(
          String(url),
          "https://catalogue.borvat.invalid/rest/v1/rpc/support_service_v1",
        );
        assert.equal(init?.method, "POST");
        calls.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify(answer), {
          status: code,
          headers: { "content-type": "application/json" },
        });
      },
    },
  });
  Object.assign(db.auth, {
    getUser: async () => ({ data: { user: { id: users[checks++] } }, error: null }),
  });
  return { calls, checks: () => checks, desk: supportDesk(db) };
}
test("a synthetic build and the exact loopback origin are both required", () => {
  const flags = {
    VITE_BORVAT_HELP: "rehearsal",
    VITE_SUPABASE_URL: "https://catalogue.borvat.invalid",
    VITE_SUPABASE_PUBLISHABLE_KEY: "local-browser-test-only",
  };
  assert.ok(supportEnabled(flags, "http://127.0.0.1:4141"));
  for (const address of [
    "http://127.0.0.1.example.org",
    "https://borvat.example",
    "https://example.invalid",
    "http://[::1]:4141",
  ])
    assert.equal(supportEnabled(flags, address), false);
  for (const other of [
    { VITE_BORVAT_HELP: "true" },
    { VITE_SUPABASE_URL: "https://live.example.com" },
    { VITE_SUPABASE_PUBLISHABLE_KEY: "other" },
  ])
    assert.equal(supportEnabled({ ...flags, ...other }, "http://127.0.0.1"), false);
});
test("source links keep only the exact article or purchased item identifier, without fallback to a different case", () => {
  assert.deepEqual(supportRoute({ item: id(1) }), { item: id(1) });
  assert.deepEqual(supportRoute({ product: id(2) }), { product: id(2) });
  assert.deepEqual(supportRoute({}), {});
  for (const r of [
    { item: "unknown" },
    { product: "" },
    { item: [id(1)] },
    { item: id(1), product: id(2) },
    { mail: "private@example.invalid" },
    { invalid: true },
    { case: id(3) },
  ])
    assert.deepEqual(supportRoute(r), { invalid: true });
});
test("the shop receives one service prompt, no customer fields, no contradictory actions or wrong scope", () => {
  assert.equal(decodeDetail(seller, ticket, task).events[0].prompt, "contents");
  for (const patch of [
    { ticket: other },
    { topic: "damage" },
    { language: "fr" },
    { state: "waitingBuyer" },
    { pending: false },
    { actions: ["answer"] },
    { email: "client@example.invalid" },
    { workspace: { name: "Other", organisation: "North", code: "00000008" } },
    { gtin: "02098406000029" },
    { source: { ...task.source, stamp: "0".repeat(64) } },
    { events: [{ ...event, channel: "buyer" }] },
    { events: [{ ...event, prompt: "stock" }] },
    { events: [{ ...event, body: "The original buyer text." }] },
    { events: [{ ...event, body: "call@example.invalid" }] },
    { events: [{ ...event, platform: false }] },
    { events: [] },
    { events: [{ ...event, user_id: other }] },
    { events: [{ ...event, at: "2026-02-31T12:33:01Z" }] },
  ])
    assert.throws(() => decodeDetail(seller, ticket, { ...task, ...patch }), /unavailable/);
  assert.throws(() => decodeDetail(customer, ticket, task));
  assert.throws(() => decodeDetail(merchant, ticket, task));
});
test("only typed replies can be reviewed and unsafe contact data is refused before a request", () => {
  const thread = decodeDetail(seller, ticket, task);
  for (const body of [
    "",
    "demo@example.invalid",
    "test (at) sample dot be",
    "e＠host",
    "https://example.nl",
    "06 12 34 56 78",
    "<a>",
    "x".repeat(1201),
  ]) {
    assert.equal(validText(body), false);
    assert.throws(() => command(seller, { action: "reply", thread, body }, key));
  }
  assert.deepEqual(command(seller, { action: "reply", thread, body: text }, key), {
    as: "seller",
    company,
    store,
    op: "send",
    key,
    confirmed: true,
    ticket,
    revision,
    action: "reply",
    body: text,
  });
  assert.throws(() => command(seller, { action: "answer", thread, body: text }, key));
  assert.throws(() => command(customer, { action: "reply", thread, body: text }, key));
  const open = {
    action: "open",
    kind: "merchant",
    topic: "catalog",
    language: "nl",
    body: text,
  } as const;
  assert.equal(command(merchant, { ...open, gtin: "96385074" }, key).gtin, "00000096385074");
  assert.throws(() => command(merchant, { ...open, topic: "invoice", gtin: "96385074" }, key));
  assert.throws(() => command(merchant, { ...open, gtin: "96385073" }, key));
  assert.throws(() => command(merchant, { ...open, kind: "general" }, key));
});
test("the SDK receives only an explicit scope and rechecks the verified account after the read", async () => {
  const { desk, calls, checks } = fixture(envelope(task));
  assert.equal((await desk.thread(seller, ticket)).source?.title, "Eiken tafel");
  assert.equal(checks(), 2);
  assert.deepEqual(calls, [
    { p_actor: who, p_request: { as: "seller", company, store, op: "thread", ticket } },
  ]);
  const before = fixture(envelope(task), [other]);
  await assert.rejects(before.desk.thread(seller, ticket), /identity/);
  assert.equal(before.calls.length, 0);
  const during = fixture(envelope(task), [who, other]);
  await assert.rejects(during.desk.thread(seller, ticket), /identity/);
  for (const patch of [
    { actor: other },
    { store: other },
    { company: other },
    { as: "buyer" },
    { message: "private" },
  ]) {
    const f = fixture({ ...envelope(task), ...patch });
    await assert.rejects(f.desk.thread(seller, ticket), /unavailable/);
  }
});
test("lists and receipt checks never accept a wrong case, a wrong retry key or extra recipients", async () => {
  const page = { total: 1, pending: 1, page: 0, items: [summary] };
  assert.equal((await fixture(envelope(page)).desk.list(seller, 0, true)).total, 1);
  for (const patch of [
    { page: 1 },
    { items: [] },
    { total: 0 },
    { pending: 0 },
    { items: [task] },
    { items: [summary, summary], pending: 2, total: 2 },
  ]) {
    await assert.rejects(
      fixture(envelope({ ...page, ...patch })).desk.list(seller, 0, true),
      /unavailable/,
    );
  }
  const draft = {
    action: "reply",
    thread: decodeDetail(seller, ticket, task),
    body: text,
  } as const;
  const ack = { ticket, key, revision: id(22) };
  const sent = fixture(envelope(ack));
  assert.deepEqual(await sent.desk.send(seller, draft, key), ack);
  assert.equal(sent.calls.length, 1);
  for (const patch of [{ key: other }, { ticket: other }, { revision }, { subject: "other" }]) {
    await assert.rejects(
      fixture(envelope({ ...ack, ...patch })).desk.send(seller, draft, key),
      /uncertain/,
    );
  }
  for (const status of ["denied", "invalid", "stale"]) {
    await assert.rejects(fixture({ status }).desk.send(seller, draft, key), new RegExp(status));
  }
  const lost = fixture({ message: "private diagnostic" }, [who, who], 503);
  await assert.rejects(lost.desk.send(seller, draft, key), /uncertain/);
  assert.equal(lost.calls.length, 1);
});

test("shopping preferences cannot invalidate or broaden a support reference", () => {
  assert.deepEqual(buyerHelpSearch({ country: "BE", lang: "fr", item: id(1) }), { item: id(1) });
  assert.deepEqual(buyerHelpSearch({ country: "DE", product: id(2) }), { product: id(2) });
  assert.deepEqual(buyerHelpSearch({ lang: "ar" }), {});
  assert.deepEqual(buyerHelpSearch({}), {});
  assert.deepEqual(supportRoute({ country: "BE", lang: "fr", item: id(1) }), { invalid: true });
  for (const extra of [
    { item: id(1), product: id(2) },
    { country: "be" },
    { lang: "FR" },
    { ticket: id(1) },
    { seller: id(1) },
    { quantity: "1" },
    { lang: ["de", "fr"] },
    { country: null },
    { lang: undefined },
  ]) {
    assert.deepEqual(buyerHelpSearch({ country: "BE", lang: "fr", item: id(1), ...extra }), {
      invalid: true,
    });
  }
});
