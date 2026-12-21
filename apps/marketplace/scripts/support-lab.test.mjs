// The browser uses the same service and SDK boundary as this fixture. A
// fetch double connects a signed-in test identity to the local SQL session.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { support, U, C } from "../../../scripts/commerce-integration/support-lab/fixture.mjs";
import { supportDesk } from "../src/lib/support/service.ts";
import { group } from "../src/lib/support/contract.ts";

function desk(pg, ctx) {
  let loss = false,
    other = false;
  const seen = [];
  const supabase = createClient("https://catalogue.borvat.invalid", "synthetic", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        assert.equal(
          String(url),
          "https://catalogue.borvat.invalid/rest/v1/rpc/support_service_v1",
        );
        assert.equal(init.method, "POST");
        const { p_request, p_actor } = JSON.parse(init.body);
        const data = await pg.call(ctx.actor, p_request, p_actor);
        seen.push(data);
        if (loss) {
          loss = false;
          throw new Error("synthetic response interrupted");
        }
        return Response.json(data);
      },
    },
  });
  Object.assign(supabase.auth, {
    getUser: async () => ({ data: { user: { id: other ? U.other : ctx.actor } }, error: null }),
  });
  const api = supportDesk(supabase);
  return {
    api,
    seen,
    lose: () => {
      loss = true;
    },
    swap: () => {
      other = true;
    },
    list: (page = 0) => api.list(ctx, page, false),
    open: (d, key = randomUUID()) => api.send(ctx, { action: "open", language: "nl", ...d }, key),
    read: (id) => api.thread(ctx, id),
    post: (thread, action, fields = {}, key = randomUUID()) =>
      api.send(ctx, { action, thread, ...fields }, key),
  };
}

test("a lost acknowledgement replays the receipt, never the action, across a full order case", async (t) => {
  const pg = await support();
  t.after(() => pg.close());
  const buyer = group(U.buyer, "buyer");
  const b = desk(pg, buyer),
    op = desk(pg, group(U.staff, "customers")),
    reviewer = desk(pg, group(U.reviewer, "customers"));
  const seller = desk(pg, group(U.seller, "seller", { company: C.org, store: C.shop }));
  const source = await b.api.prepare(buyer, "order", C.line);
  const fields = {
    kind: "order",
    source,
    topic: "delivery",
    body: "Er ontbreekt een deel van mijn tafel.",
  };
  const key = randomUUID();
  b.lose();
  await assert.rejects(b.open(fields, key), /uncertain/);
  const ack = await b.open(fields, key);
  const c = await b.read(ack.ticket);
  assert.equal(c.events.length, 1);
  assert.equal((await seller.list()).total, 0);
  const first = await op.read(c.ticket);
  assert.equal(first.workspace.name, "Linde West");
  const take = await op.post(first, "consult", { prompt: "contents" });
  assert.equal(take.ticket, c.ticket);
  const assigned = (await seller.list()).items[0];
  const service = await seller.read(assigned.ticket);
  const internal = "De poten horen bij een tweede doos.";
  const k = randomUUID();
  seller.lose();
  await assert.rejects(seller.post(service, "reply", { body: internal }, k), /uncertain/);
  await seller.post(service, "reply", { body: internal }, k);
  const joined = await op.read(c.ticket);
  assert.equal(joined.events.length, 3);
  assert.equal(joined.events.at(-1).body, internal);
  await assert.rejects(op.post(joined, "answer", { body: internal }), /invalid/);
  const clean = "Kun je bevestigen hoeveel dozen je hebt gekregen?";
  await op.post(joined, "answer", { body: clean });
  const details = await b.read(c.ticket);
  assert.deepEqual(
    details.events.map((e) => e.body),
    [fields.body, clean],
  );
  await b.post(details, "review", { body: "Graag een tweede beoordeling." });
  assert.equal((await op.list()).total, 0);
  const escalated = await reviewer.read(c.ticket);
  assert.deepEqual(escalated.actions, ["answer"]);
  await reviewer.post(escalated, "answer", { body: "Bedankt voor de aanvullende informatie." });
  await b.post(await b.read(c.ticket), "close");
  assert.deepEqual((await b.read(c.ticket)).actions, []);
  assert.doesNotMatch(JSON.stringify(seller.seen), /ontbreekt|hoeveel|beoordeling|aanvullende/);
  assert.doesNotMatch(JSON.stringify(b.seen), /poten|tweede doos|Linde West|Linde Groep/);
  b.swap();
  await assert.rejects(b.read(c.ticket), /identity/);
});

test("store selection and GTIN checks round-trip through the typed merchant channel without joining buyer threads", async (t) => {
  const pg = await support();
  t.after(() => pg.close());
  const actor = group(U.seller, "merchant", { company: C.org, store: C.east });
  const deskA = desk(pg, actor);
  const shops = await deskA.api.shops(U.seller, "merchant");
  assert.equal(shops.length, 3);
  const ack = await deskA.open({
    kind: "merchant",
    topic: "catalog",
    gtin: "036000291452",
    language: "fr",
    body: "La fiche de mon article est incomplète.",
  });
  const op = desk(pg, group(U.service, "merchants"));
  const read = await op.read(ack.ticket);
  assert.equal(read.gtin, "00036000291452");
  assert.equal(read.language, "fr");
  assert.equal(read.workspace.name, "Linde Oost");
  await op.post(read, "answer", { body: "Une couleur est encore manquante." });
  assert.equal((await deskA.read(ack.ticket)).events[1].body, "Une couleur est encore manquante.");
  const buyer = desk(pg, group(U.seller, "buyer"));
  assert.equal((await buyer.list()).total, 0);
  const deskB = desk(pg, group(U.seller, "merchant", { company: C.org, store: C.shop }));
  await assert.rejects(deskB.read(ack.ticket), /denied/);
});
