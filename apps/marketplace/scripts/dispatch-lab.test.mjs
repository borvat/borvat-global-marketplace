// Real SDK query serialization and local PostgreSQL. Identity and HTTP are synthetic.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import {
  C,
  alt,
  org,
  other,
  person,
  examples,
  protectedDB,
  line,
  order,
} from "../../../scripts/commerce-integration/dispatch-lab/fixture.mjs";
import {
  dispatchRequest,
  dispatchPath,
} from "../../../scripts/commerce-integration/dispatch-lab/bridge.mjs";
import {
  readDispatch,
  dispatchCode,
  dispatchError,
  dispatchRemaining,
} from "../src/lib/shipping/dispatch.ts";

const company = { actor: person, company: org };
const endpoint = "https://catalogue.borvat.invalid";
function setup(db) {
  const ctx = { reads: [], actor: person, after: null, inject: null, error: null, checks: 0 };
  const sdk = createClient(endpoint, "synthetic", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        try {
          assert.equal(String(url), endpoint + dispatchPath);
          assert.equal(init.method, "POST");
          const args = JSON.parse(init.body);
          ctx.reads.push(args);
          const result = await dispatchRequest(db, ctx.actor, args);
          if (ctx.after) ctx.after();
          if (ctx.inject) ctx.inject(result);
          return Response.json(result.body, { status: result.status });
        } catch (e) {
          ctx.error = e;
          throw e;
        }
      },
    },
  });
  sdk.auth.getUser = async () => {
    ctx.checks++;
    return { data: { user: { id: ctx.actor } }, error: null };
  };
  return Object.assign(ctx, {
    read: (q, scope = company, signal) => readDispatch(sdk, scope, q, signal),
    page: (previous, extra, scope = company) =>
      readDispatch(sdk, scope, {
        previous,
        account: C.first,
        group: "all",
        gtin: null,
        number: 1,
        ...extra,
      }),
  });
}

test("only explicit channels and barcode filters are sent and only scoped results are retained", async (t) => {
  const db = await protectedDB();
  t.after(db.close);
  for (const k of [C.first, C.linked, C.abroad]) await examples(db, k === C.first ? 117 : 10, k);
  const a = setup(db);
  const directory = await a.read();
  assert.equal(directory.page, null);
  assert.deepEqual(a.reads, [
    {
      p_actor: person,
      p_company: org,
      p_account: null,
      p_group: "all",
      p_gtin: null,
      p_page: 1,
      p_revision: null,
    },
  ]);
  assert.ok(Object.isFrozen(directory.accounts[0]));
  assert.equal(a.checks, 2);
  assert.ok(dispatchRemaining(directory) > 0 && dispatchRemaining(directory) <= 60000);
  for (const [prev, opt, ctx] of [
    [directory, { account: C.private }],
    [directory, { number: 2 }],
    [directory, { number: 0 }],
    [directory, { group: "inbox" }],
    [directory, { gtin: "036000291452" }],
    [directory, { gtin: "00036000291451" }],
    [directory, {}, { actor: person, company: other }],
    [structuredClone(directory), {}],
  ])
    await assert.rejects(a.page(prev, opt, ctx), /dispatch_(unavailable|expired)/);
  assert.equal(a.reads.length, 1);
  const first = await a.page(directory);
  assert.equal(first.page.entries.length, 24);
  assert.ok(Object.isFrozen(first.page.entries[0]));
  const second = await a.page(first, { number: 2 });
  assert.equal(a.reads.at(-1).p_revision, first.page.revision);
  assert.equal(second.page.entries[0].line, line(3));
  assert.equal(second.page.entries[0].order, order(3));
  const waiting = await a.page(second, { group: "waiting" });
  assert.deepEqual(waiting.page.entries, second.page.entries);
  await assert.rejects(a.page(waiting, { group: "waiting", number: 3 }), /dispatch_unavailable/);
  const code = dispatchCode("036000291452");
  assert.equal(code, "00036000291452");
  assert.equal(dispatchCode("036000291453"), null);
  const filtered = await a.page(waiting, { gtin: code });
  assert.equal(a.reads.at(-1).p_revision, null);
  assert.equal(a.reads.at(-1).p_gtin, code);
  assert.ok(filtered.page.entries.every((e) => dispatchCode(e.ean) === code));
  const altSlot = await a.page(filtered, { account: C.linked });
  assert.equal(altSlot.page.counts.all, 10);
  assert.equal(altSlot.page.gtin, null);
  assert.equal(altSlot.page.entries[0].line, line(10001));
  const altCo = await a.read(undefined, { actor: person, company: other });
  const elsewhere = await a.page(altCo, { account: C.abroad }, { actor: person, company: other });
  assert.equal(elsewhere.page.entries[0].line, line(30001));
  assert.equal(a.error, null);
});

test("lost, malformed or overbroad responses are withheld, including changed identity during transport", async (t) => {
  const db = await protectedDB();
  t.after(db.close);
  await examples(db, 117);
  const a = setup(db);
  const dir = await a.read(),
    first = await a.page(dir);
  const corrupt = [
    (x) => (x.actor = alt),
    (x) => (x.company = other),
    (x) => (x.expires = x.observed),
    (x) => (x.expires = new Date(Date.parse(x.observed) + 61000).toISOString()),
    (x) => (x.observed = "2026-02-31T01:02:03Z"),
    (x) => (x.observed = "broken"),
    (x) => (x.accounts[0].name = "no@private.invalid"),
    (x) => x.accounts.reverse(),
    (x) => x.accounts.pop(),
    (x) => (x.accounts[1].id = x.accounts[0].id),
    (x) => (x.accounts[0].slot = 99),
    (x) => (x.accounts[1].slot = x.accounts[0].slot),
    (x) => (x.barcode = false),
    (x) => (x.page = null),
    (x) => (x.page.revision = "a".repeat(64)),
    (x) => (x.page.account = C.linked),
    (x) => (x.page.number = 1),
    (x) => (x.page.group = "waiting"),
    (x) => (x.page.gtin = "00036000291452"),
    (x) => x.page.counts.all--,
    (x) => {
      x.page.counts.all += 1;
      x.page.counts.managed += 1;
    },
    (x) => x.page.entries.pop(),
    (x) => x.page.entries.reverse(),
    (x) => (x.page.entries[1] = x.page.entries[0]),
    (x) => (x.page.entries[0].order = "unavailable"),
    (x) => (x.page.entries[0].tracking = "sample"),
    (x) => (x.page.entries[0].ordered = "3000-01-01T10:00:00Z"),
    (x) => (x.page.entries[0].units = 0),
    (x) => (x.page.entries[0].ean = "036000291453"),
    (x) => (x.page.entries[0].ean = "x@private.invalid"),
    (x) => (x.page.entries[0].group = "managed"),
    (x) => (x.page.entries[0].state = "confirmed"),
    (x) => (x.page.entries[0].line = first.page.entries[0].line),
    (x) => (x.page.entries[0].state = "refunded"),
    (x) => (x.orderSource = { buyer: "private" }),
  ];
  for (const change of corrupt) {
    a.inject = ({ body }) => change(body);
    await assert.rejects(
      a.page(first, { number: 2 }),
      /dispatch_(unavailable|expired|changed)/,
      String(change),
    );
    assert.equal(a.error, null);
  }
  a.inject = ({ body }) => {
    body.page.entries[0].ean = "4006381333931";
  };
  await assert.rejects(a.page(first, { gtin: "00036000291452" }), /unavailable/);
  a.inject = ({ body }) => {
    body.page.entries[0].units += 2;
  };
  await assert.rejects(a.page(first, { group: "check" }), /changed/);
  a.inject = ({ body }) => {
    body.page.entries[0].line = line(9999);
  };
  await assert.rejects(a.page(first, { group: "check" }), /changed/);
  a.inject = ({ body }) => {
    body.page = first.page;
  };
  await assert.rejects(a.read(), /unavailable/);
  a.inject = null;
  a.after = () => {
    a.actor = alt;
  };
  await assert.rejects(a.page(first, { number: 2 }), /unavailable/);
  const calls = a.reads.length;
  await assert.rejects(a.read(), /unavailable/);
  assert.equal(a.reads.length, calls);
  assert.equal(a.error, null);
});
test("an edited ledger, removed permission, oversized set and missing service never fall back to raw tables", async (t) => {
  const db = await protectedDB();
  t.after(db.close);
  await examples(db, 31);
  const a = setup(db),
    dir = await a.read(),
    first = await a.page(dir);
  await db.run("update public.channel_order_lines set quantity=5 where id=$1", [line(1)]);
  await assert.rejects(a.page(first, { number: 2 }), (e) => dispatchError(e) === "changed");
  const latest = await a.page(first, { restart: true });
  assert.equal(latest.page.entries[0].units, 5);
  await db.run("delete from dispatch_private_v1.assignments where actor=$1 and account=$2", [
    person,
    C.first,
  ]);
  await assert.rejects(a.page(latest, { number: 2 }), (e) => dispatchError(e) === "unavailable");
  await assert.rejects(
    a.page(latest, { account: C.linked }),
    (e) => dispatchError(e) === "changed",
  );
  await examples(db, 5001, C.linked);
  await assert.rejects(
    a.page(await a.read(), { account: C.linked }),
    (e) => dispatchError(e) === "limit",
  );
  for (const [status, code] of [
    [404, "PGRST202"],
    [401, "401"],
    [500, "XXXX"],
  ]) {
    a.inject = (x) =>
      Object.assign(x, {
        status,
        body: { code, message: "RESTRICTED", details: "sample@private.invalid" },
      });
    await assert.rejects(a.read(), (e) => e.message === "dispatch_unavailable");
  }
  a.inject = null;
  const cancel = new AbortController();
  cancel.abort();
  const used = a.reads.length;
  await assert.rejects(a.read(undefined, company, cancel.signal), /unavailable/);
  assert.equal(a.reads.length, used);
  assert.equal(a.error, null);
});
test("network time consumes the display interval, including a backwards change to the client clock", async (t) => {
  const db = await protectedDB();
  t.after(db.close);
  const a = setup(db);
  const started = Date.now();
  let elapsed = 11,
    utc = started;
  t.mock.method(Date, "now", () => utc);
  t.mock.method(performance, "now", () => elapsed);
  a.after = () => {
    elapsed += 45000;
    utc -= 5000;
  };
  const page = await a.read();
  assert.ok(dispatchRemaining(page) > 14000 && dispatchRemaining(page) <= 15000);
  elapsed += 15000;
  assert.ok(dispatchRemaining(page) <= 0);
  await assert.rejects(a.page(page), /expired/);
  a.after = () => {
    elapsed += 60001;
  };
  await assert.rejects(a.read(), (e) => dispatchError(e) === "expired");
  a.after = () => {
    utc = started + 90000;
  };
  await assert.rejects(a.read(), (e) => dispatchError(e) === "expired");
  assert.equal(a.error, null);
});

import { dispatchEnabled } from "../src/lib/shipping/dispatch-profile.ts";
test("loopback, inert catalogue key and a dedicated trial switch are all required", () => {
  const flags = {
    VITE_BORVAT_DISPATCH: "rehearsal",
    VITE_SUPABASE_URL: "https://catalogue.borvat.invalid",
    VITE_SUPABASE_PUBLISHABLE_KEY: "local-browser-test-only",
  };
  const loop = "http://127.0.0.1:4175";
  assert.equal(dispatchEnabled(flags, loop), true);
  for (const key of Object.keys(flags)) {
    assert.equal(dispatchEnabled({ ...flags, [key]: undefined }, loop), false);
    assert.equal(dispatchEnabled({ ...flags, [key]: "live" }, loop), false);
  }
  for (const origin of [
    "https://example.invalid",
    "http://localhost:4175",
    "http://127.0.0.1.example.invalid",
    "http://127.0.0.1:4175@other.invalid",
  ]) {
    assert.equal(dispatchEnabled(flags, origin), false);
  }
});
