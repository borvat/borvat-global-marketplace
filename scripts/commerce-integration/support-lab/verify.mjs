// Claims about the fixture apply to this candidate and these reviewed
// excerpts only. Every run creates and closes its own native database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import {
  candidate,
  control,
  provision,
  rpc,
  support,
  U,
  C,
  id,
} from "./fixture.mjs";
const buyer = { as: "buyer" };
const shop = { as: "seller", company: C.org, store: C.shop };
const east = { ...shop, store: C.east };
const outside = { as: "seller", company: C.external, store: C.foreign };
const merchant = { ...shop, as: "merchant" };
const staff = { as: "customers" };
const agents = { as: "merchants" };
const list = (as, pending = false, page = 0) => ({
  ...as,
  op: "list",
  pending,
  page,
});
const read = (as, ticket) => ({ ...as, op: "thread", ticket });
const compose = (kind, ref) => ({ ...buyer, op: "prepare", kind, ref });
const first = (as, fields) => ({
  ...as,
  op: "send",
  action: "open",
  key: randomUUID(),
  confirmed: true,
  language: "nl",
  ...fields,
});
const act = (as, t, action, data = {}) => ({
  ...as,
  op: "send",
  key: randomUUID(),
  confirmed: true,
  action,
  ticket: t.ticket,
  revision: t.revision,
  ...data,
});
const orderText = "De verpakking heeft een scheur aan de zijkant.";
const shopText = "Wij hebben de doos met de hand verpakt.";
const response = "Wij kijken samen naar een oplossing voor je levering.";
function safe(result) {
  assert.doesNotMatch(
    JSON.stringify(result),
    /owner@example|@|postcode|shipping_address|0600000001|1000AA|support_email|actor_id|session|bearer/i,
  );
}
async function ok(db, actor, input) {
  const r = await db.call(actor, input);
  assert.equal(
    r.status,
    "ok",
    input.as + " " + (input.action ?? input.op) + " " + r.status,
  );
  safe(r);
  assert.deepEqual(Object.keys(r).sort(), [
    "actor",
    "as",
    "company",
    "data",
    "status",
    "store",
  ]);
  assert.equal(r.actor, actor);
  assert.equal(r.as, input.as);
  assert.equal(r.company, input.company ?? null);
  assert.equal(r.store, input.store ?? null);
  return r.data;
}
async function no(db, actor, input, status = "denied") {
  assert.deepEqual(
    await db.call(actor, input),
    { status },
    input.as + " " + (input.action ?? input.op),
  );
}
async function sourceOpen(db, kind = "order", ref = C.line, actor = U.buyer) {
  const description = await ok(db, actor, compose(kind, ref));
  assert.equal(description.ref, ref);
  return first(buyer, {
    kind,
    ref,
    stamp: description.stamp,
    topic: kind === "order" ? "damage" : "contents",
    body: orderText,
  });
}
async function ready(t) {
  const db = await support();
  t.after(() => db.close());
  return db;
}

test("candidate can be rolled back, original orders and roles are unchanged", async (t) => {
  const db = await control();
  t.after(() => db.close());
  const state = async () =>
    (
      await db.run(`select
   (select jsonb_agg(o order by o.id) from public.orders o) as orders,
   (select jsonb_agg(i order by i.id) from public.order_items i) as items,
   (select jsonb_agg(r order by r.id) from public.user_roles r) as roles,
   to_regprocedure('public.support_service_v1(uuid,jsonb)') as f,
   to_regnamespace('support_private_v1') as n`)
    ).rows[0];
  const before = await state();
  const c = await db.pool.connect();
  try {
    await c.query("begin");
    await c.query(candidate());
    assert.equal(
      (
        await c.query(
          "select to_regnamespace('support_private_v1') is not null as yes",
        )
      ).rows[0].yes,
      true,
    );
    await c.query("rollback");
  } finally {
    c.release();
  }
  assert.deepEqual(await state(), before);
  await db.run(candidate());
  await provision(db);
  assert.deepEqual({ ...(await state()), f: null, n: null }, before);
});

test("an order question stays with the platform until a separate reviewed request, with no cross-posting", async (t) => {
  const db = await ready(t);
  const a = await sourceOpen(db);
  const opened = await ok(db, U.buyer, a);
  assert.deepEqual(await ok(db, U.buyer, a), opened);
  await no(db, U.buyer, { ...a, body: "Andere vraag." }, "stale");
  await no(db, U.other, read(buyer, opened.ticket));
  await no(db, U.seller, read(shop, opened.ticket));
  assert.equal((await ok(db, U.seller, list(shop))).total, 0);
  assert.equal((await ok(db, U.seller, list(merchant))).total, 0);
  assert.equal((await ok(db, U.staff, list(staff, true))).total, 1);
  const before = await ok(db, U.staff, read(staff, opened.ticket));
  assert.deepEqual(before.actions, ["answer", "consult"]);
  assert.equal(before.events[0].body, orderText);
  await no(
    db,
    U.staff,
    act(staff, before, "consult", { body: orderText, prompt: "dispatch" }),
    "invalid",
  );
  await no(
    db,
    U.staff,
    act(staff, before, "consult", { prompt: "stock" }),
    "invalid",
  );
  const command = act(staff, before, "consult", { prompt: "dispatch" });
  await no(db, U.staff, { ...command, confirmed: false }, "invalid");
  const ack = await ok(db, U.staff, command);
  assert.deepEqual(await ok(db, U.staff, command), ack);
  await no(
    db,
    U.staff,
    act(staff, before, "answer", { body: response }),
    "stale",
  );
  const sent = await ok(db, U.seller, list(shop, true));
  assert.equal(sent.pending, 1);
  assert.equal(sent.total, 1);
  assert.notEqual(sent.items[0].ticket, opened.ticket);
  const requestId = sent.items[0].ticket;
  assert.equal((await ok(db, U.seller, list(east))).total, 0);
  assert.equal((await ok(db, U.external, list(outside))).total, 0);
  assert.equal((await ok(db, U.colleague, list(shop))).total, 0);
  assert.equal((await ok(db, U.service, list(agents))).total, 0);
  await no(db, U.seller, read(east, requestId));
  await no(db, U.seller, read(shop, opened.ticket));
  await no(db, U.buyer, read(buyer, requestId));
  const card = await ok(db, U.seller, read(shop, requestId));
  assert.deepEqual(card.actions, ["reply"]);
  assert.equal(card.events.length, 1);
  assert.equal(card.events[0].prompt, "dispatch");
  assert.equal(card.events[0].body, null);
  assert.equal(card.source.ref, C.line);
  const result = await ok(
    db,
    U.seller,
    act(shop, card, "reply", { body: shopText }),
  );
  for (const value of [
    U.buyer,
    U.staff,
    C.receipt,
    opened.ticket,
    "scheur",
    "damage",
  ])
    assert.ok(!JSON.stringify([sent, card, result]).includes(value));
  const customer = await ok(db, U.buyer, read(buyer, opened.ticket));
  assert.equal(customer.state, "waitingPlatform");
  assert.equal(customer.events.length, 1);
  assert.notEqual(customer.revision, opened.revision);
  assert.doesNotMatch(
    JSON.stringify(customer),
    /verpakt|dispatch|seller|consult/,
  );
  const answer = await ok(db, U.staff, read(staff, opened.ticket));
  assert.equal(answer.events.length, 3);
  assert.equal(answer.events[2].body, shopText);
  for (const body of [
    shopText,
    "Reactie van de winkel · " + shopText,
    shopText.toUpperCase(),
  ])
    await no(db, U.staff, act(staff, answer, "answer", { body }), "invalid");
  const answered = await ok(
    db,
    U.staff,
    act(staff, answer, "answer", { body: response }),
  );
  const seller = await ok(db, U.seller, read(shop, requestId));
  assert.deepEqual(seller.actions, []);
  assert.equal(seller.events.length, 2);
  assert.ok(!JSON.stringify(seller).includes(response));
  const inbox = await ok(db, U.seller, list(shop, true));
  assert.deepEqual(inbox, { total: 1, pending: 0, page: 0, items: [] });
  const final = await ok(db, U.buyer, read(buyer, answered.ticket));
  assert.equal(final.events[1].body, response);
  assert.equal(final.state, "waitingBuyer");
  await ok(db, U.buyer, act(buyer, final, "close"));
  assert.deepEqual(
    (await ok(db, U.buyer, read(buyer, final.ticket))).actions,
    [],
  );
  assert.ok(
    Number(
      (await db.run("select count(*) as n from support_private_v1.inspections"))
        .rows[0].n,
    ) >= 2,
  );
});

test("each role requires a matching session, shop assignment or independent roster, even on a known ticket", async (t) => {
  const db = await ready(t);
  const a = await sourceOpen(db);
  const opened = await ok(db, U.buyer, a);
  for (const role of ["anon", "service_role"]) {
    await assert.rejects(
      db.as(U.buyer, (c) => rpc(c, U.buyer, list(buyer)), role),
      { code: "42501" },
    );
  }
  for (const actor of [U.buyer, U.staff, U.seller]) {
    for (const table of [
      "tickets",
      "events",
      "agents",
      "representatives",
      "bindings",
      "receipts",
      "inspections",
    ]) {
      await assert.rejects(
        db.as(actor, (c) =>
          c.query("select * from support_private_v1." + table),
        ),
        { code: "42501" },
      );
    }
  }
  assert.deepEqual(
    await db.call(U.other, read(buyer, opened.ticket), U.buyer),
    { status: "denied" },
  );
  await no(db, null, list(buyer));
  await no(db, U.buyer, list(staff));
  await no(db, U.admin, list(staff));
  await no(db, U.service, list(staff));
  await no(db, U.staff, list(agents));
  await no(db, U.seller, list(outside));
  await no(db, U.seller, list({ ...shop, company: C.org2 }));
  await no(db, U.seller, list({ ...shop, store: C.foreign }));
  await no(db, U.seller, list({ as: "seller" }));
  await no(db, U.other, compose("order", C.line));
  await no(db, U.buyer, compose("product", C.draft));
  assert.equal((await ok(db, U.affiliate, list(staff))).total, 0);
  await no(db, U.affiliate, read(staff, opened.ticket));
  const self = await ok(
    db,
    U.author,
    first(buyer, {
      kind: "general",
      topic: "account",
      body: "Mijn eigen vraag.",
    }),
  );
  await no(db, U.author, read(staff, self.ticket));
  const viewed = await ok(db, U.staff, read(staff, opened.ticket));
  await db.run(
    "update support_private_v1.agents set until_at=now() where actor=$1",
    [U.staff],
  );
  await no(db, U.staff, act(staff, viewed, "answer", { body: response }));
  await db.run(
    "delete from public.user_roles where user_id=$1 and role='admin'",
    [U.reviewer],
  );
  await no(db, U.reviewer, list(staff));
  const shops = await ok(db, U.seller, { as: "merchant", op: "shops" });
  assert.equal(shops.length, 3);
  assert.deepEqual(
    new Set(shops.map((s) => s.store)),
    new Set([C.shop, C.east, C.north]),
  );
  assert.equal(
    (await ok(db, U.colleague, { as: "seller", op: "shops" })).length,
    1,
  );
});

test("one receipt, two merchants, one current article and one unbound line do not share recipients", async (t) => {
  const db = await ready(t);
  for (const [kind, ref, shopScope, vendor, prompt, units] of [
    ["order", C.line, shop, U.seller, "dispatch", 1],
    ["order", C.split, outside, U.external, "return", 2],
    ["product", C.article, east, U.seller, "stock", 1],
  ]) {
    const command = await sourceOpen(db, kind, ref);
    const opened = await ok(db, U.buyer, command);
    await no(db, U.buyer, { ...command, key: randomUUID() }, "stale");
    const thread = await ok(db, U.staff, read(staff, opened.ticket));
    assert.equal(thread.source.quantity, units);
    assert.ok(!JSON.stringify(thread).includes(U.buyer));
    await ok(db, U.staff, act(staff, thread, "consult", { prompt }));
    const tasks = await ok(db, vendor, list(shopScope));
    assert.equal(tasks.total, 1);
    const request = await ok(
      db,
      vendor,
      read(shopScope, tasks.items[0].ticket),
    );
    assert.equal(request.source.ref, ref);
    assert.equal(request.source.quantity, units);
    assert.equal(request.events[0].prompt, prompt);
  }
  for (const cmd of [
    await sourceOpen(db, "order", C.unbound),
    first(buyer, {
      kind: "general",
      topic: "other",
      body: "Hoe gebruik ik de website?",
    }),
  ]) {
    const opened = await ok(db, U.buyer, cmd);
    const thread = await ok(db, U.staff, read(staff, opened.ticket));
    assert.deepEqual(thread.actions, ["answer"]);
    await no(
      db,
      U.staff,
      act(staff, thread, "consult", { prompt: "contents" }),
    );
    await ok(db, U.staff, act(staff, thread, "answer", { body: response }));
  }
  assert.equal((await ok(db, U.seller, list(shop))).total, 1);
});

test("the product quote, frozen binding and active membership are rechecked on each request", async (t) => {
  const db = await ready(t);
  const quote = await sourceOpen(db, "product", C.article);
  await db.run("update public.products set price_cents=15000 where id=$1", [
    C.article,
  ]);
  await no(db, U.buyer, quote, "stale");
  const changed = await ok(
    db,
    U.buyer,
    await sourceOpen(db, "product", C.article),
  );
  assert.deepEqual(
    (await ok(db, U.staff, read(staff, changed.ticket))).actions,
    ["answer"],
  );
  const o = await ok(db, U.buyer, await sourceOpen(db));
  await ok(db, U.staff, act(staff, o, "consult", { prompt: "contents" }));
  const sent = (await ok(db, U.seller, list(shop))).items[0];
  const opened = await ok(db, U.seller, read(shop, sent.ticket));
  const respond = act(shop, opened, "reply", { body: shopText });
  for (const [change, restore] of [
    [
      "update public.company_members set status='suspended' where user_id=$1",
      "update public.company_members set status='active' where user_id=$1",
    ],
    [
      "delete from public.user_roles where user_id=$1 and role='seller'",
      "insert into public.user_roles(user_id,role) values($1,'seller')",
    ],
  ]) {
    await db.run(change, [U.seller]);
    await no(db, U.seller, list(shop));
    await no(db, U.seller, respond);
    await db.run(restore, [U.seller]);
  }
  await db.run("update support_private_v1.bindings set shop=$1 where ref=$2", [
    C.east,
    C.line,
  ]);
  await no(db, U.seller, respond);
  assert.equal((await ok(db, U.seller, list(shop))).total, 0);
  assert.equal((await ok(db, U.seller, list(east))).total, 0);
  await ok(
    db,
    U.staff,
    act(staff, await ok(db, U.staff, read(staff, o.ticket)), "answer", {
      body: response,
    }),
  );
});

test("real transaction contention serializes a retry and one of two independent answers", async (t) => {
  const db = await ready(t);
  const a = await sourceOpen(db);
  async function race(u, input, v, other) {
    const locked = Promise.withResolvers(),
      started = Promise.withResolvers(),
      release = Promise.withResolvers();
    const firstTx = db.as(u, async (c) => {
      const result = await rpc(c, u, input);
      locked.resolve(c.processID);
      await release.promise;
      return result;
    });
    firstTx.catch(locked.reject);
    const firstPid = await locked.promise;
    const secondTx = db.as(v, async (c) => {
      started.resolve(c.processID);
      return rpc(c, v, other);
    });
    try {
      const secondPid = await started.promise;
      assert.notEqual(firstPid, secondPid);
      let blocked = false;
      for (let attempt = 0; attempt < 80 && !blocked; attempt++) {
        const { rows } = await db.run(
          "select $1::integer=any(pg_blocking_pids($2::integer)) as waited",
          [firstPid, secondPid],
        );
        blocked = rows[0].waited;
      }
      assert.equal(
        blocked,
        true,
        "observed the second backend waiting on the first",
      );
    } finally {
      release.resolve();
    }
    return Promise.all([firstTx, secondTx]);
  }
  const [created, retried] = await race(U.buyer, a, U.buyer, a);
  assert.equal(created.status, "ok");
  assert.deepEqual(retried, created);
  const t1 = await ok(db, U.staff, read(staff, created.data.ticket));
  const t2 = await ok(db, U.reviewer, read(staff, created.data.ticket));
  assert.equal(t1.revision, t2.revision);
  const confirmation = act(staff, t1, "answer", { body: response });
  const [accepted, rejected] = await race(
    U.staff,
    confirmation,
    U.reviewer,
    act(staff, t2, "answer", { body: "Een tweede antwoord." }),
  );
  assert.equal(accepted.status, "ok");
  assert.deepEqual(rejected, { status: "stale" });
  assert.deepEqual(await db.call(U.staff, confirmation), accepted);
  const current = await ok(db, U.buyer, read(buyer, created.data.ticket));
  assert.equal(current.events.length, 2);
  assert.equal(current.events.at(-1).body, response);
  assert.equal(
    (await db.run("select key from support_private_v1.receipts")).rowCount,
    2,
  );
});

test("merchant assistance is private to the initiating representative and the selected shop, including GTIN retries", async (t) => {
  const db = await ready(t);
  const a = first(merchant, {
    kind: "merchant",
    topic: "catalog",
    gtin: "2098406000029",
    body: "De foto van deze lamp ontbreekt.",
  });
  for (const bad of [
    2098406000029,
    "2098406000028",
    "0612345678",
    "00000000",
    " 2098406000029",
    "",
    null,
  ])
    await no(db, U.seller, { ...a, gtin: bad }, "invalid");
  await no(db, U.seller, { ...a, topic: "invoice" }, "invalid");
  const receipt = await ok(db, U.seller, a);
  assert.deepEqual(
    await ok(db, U.seller, { ...a, gtin: "02098406000029" }),
    receipt,
  );
  await no(db, U.seller, { ...a, store: C.east }, "stale");
  await no(db, U.seller, read({ ...merchant, store: C.east }, receipt.ticket));
  await no(db, U.colleague, read(merchant, receipt.ticket));
  await no(db, U.affiliate, read(agents, receipt.ticket));
  await no(db, U.seller, read(shop, receipt.ticket));
  await no(db, U.staff, read(staff, receipt.ticket));
  assert.equal((await ok(db, U.seller, list(shop))).total, 0);
  assert.equal((await ok(db, U.staff, list(staff))).total, 0);
  const ticket = await ok(db, U.service, read(agents, receipt.ticket));
  assert.equal(ticket.gtin, "02098406000029");
  assert.deepEqual(ticket.actions, ["answer"]);
  await no(
    db,
    U.service,
    act(agents, ticket, "consult", { prompt: "contents" }),
  );
  const answer = await ok(
    db,
    U.service,
    act(agents, ticket, "answer", {
      body: "Stuur je artikel opnieuw ter beoordeling.",
    }),
  );
  const current = await ok(db, U.seller, read(merchant, answer.ticket));
  assert.equal(current.state, "waitingMerchant");
  assert.equal(current.events.length, 2);
  assert.equal((await ok(db, U.seller, list(merchant, true))).pending, 1);
  assert.equal(
    (await ok(db, U.seller, list({ ...merchant, store: C.east }))).total,
    0,
  );
  await ok(
    db,
    U.seller,
    act(merchant, current, "reply", { body: "Ik heb het geprobeerd." }),
  );
  await db.run(
    "update public.merchant_stores set status='suspended' where id=$1",
    [C.shop],
  );
  assert.equal((await ok(db, U.seller, list(merchant))).total, 0);
  await no(db, U.seller, read(merchant, answer.ticket));
  await no(db, U.seller, a);
  const restricted = await ok(
    db,
    U.seller,
    first(merchant, {
      kind: "merchant",
      topic: "account",
      body: "Waarom is mijn account beperkt?",
    }),
  );
  assert.equal((await ok(db, U.seller, list(merchant))).total, 1);
  const newShop = await ok(db, U.seller, { as: "merchant", op: "shops" });
  assert.equal(newShop.find((x) => x.store === C.shop).status, "suspended");
  await db.run(
    "update public.merchant_stores set status='closed' where id=$1",
    [C.shop],
  );
  await no(db, U.seller, read(merchant, restricted.ticket));
  const atEast = { ...merchant, store: C.east };
  for (const gtin of ["96385074", "036000291452", "02098406000029"]) {
    const ack = await ok(db, U.seller, {
      ...a,
      ...atEast,
      gtin,
      key: randomUUID(),
    });
    const seen = await ok(db, U.service, read(agents, ack.ticket));
    assert.equal(seen.gtin, gtin.padStart(14, "0"));
  }
});

test("customer and merchant requests for review require a different operator, with no monetary command", async (t) => {
  const db = await ready(t);
  for (const [client, actor, agent, role, topic] of [
    [buyer, U.buyer, U.staff, staff, "returns"],
    [merchant, U.seller, U.service, agents, "payout"],
  ]) {
    const started = await ok(
      db,
      actor,
      first(client, {
        kind: client === buyer ? "general" : "merchant",
        topic,
        body: "Vraag over de status.",
      }),
    );
    let answered = await ok(
      db,
      agent,
      act(role, started, "answer", {
        body: "Controleer de laatste status op de website.",
      }),
    );
    const check = await ok(
      db,
      actor,
      act(client, answered, "review", {
        body: "Ik wil een nieuwe beoordeling.",
      }),
    );
    await no(db, agent, read(role, check.ticket));
    assert.equal((await ok(db, agent, list(role, true))).pending, 0);
    await no(db, agent, act(role, check, "answer", { body: response }));
    const current = await ok(db, U.reviewer, read(role, check.ticket));
    assert.deepEqual(current.actions, ["answer"]);
    assert.equal(current.events.at(-1).action, "review");
    await no(
      db,
      U.reviewer,
      act(role, current, "refund", { body: response }),
      "invalid",
    );
    answered = await ok(
      db,
      U.reviewer,
      act(role, current, "answer", { body: response }),
    );
    const final = await ok(db, actor, act(client, answered, "close"));
    assert.deepEqual(
      (await ok(db, actor, read(client, final.ticket))).actions,
      [],
    );
    await no(db, actor, act(client, final, "reply", { body: response }));
  }
});

test("private text and hidden extra arguments fail before a single receipt or counter changes", async (t) => {
  const db = await ready(t);
  const a = first(buyer, {
    kind: "general",
    topic: "account",
    body: "Mijn vraag gaat over aanmelden.",
  });
  for (const body of [
    "",
    " ",
    "test ".repeat(310),
    "owner@example.invalid",
    "test＠example.invalid",
    "test [at] mail [dot] nl",
    "www.example.invalid",
    "https://example.nl",
    "06 12 34 56 78",
    "٠٦١٢٣٤٥٦٧٨",
    "０６１２３４５６７８",
    "https:\u200B//example.nl",
    "test\u202E",
    "app%40mail",
    "<img src=logo>",
    { value: "text" },
    ["Een zin."],
  ])
    await no(db, U.buyer, { ...a, body }, "invalid");
  for (const patch of [
    { company: C.org },
    { ref: C.line },
    { merchant: U.seller },
    { actor: U.other },
    { confirmed: "true" },
    { language: "x" },
    { store: C.shop },
    { gtin: "96385074" },
    { extra_secret: "private" },
    { attachment: "data:..." },
  ])
    await no(db, U.buyer, { ...a, ...patch }, "invalid");
  assert.equal((await ok(db, U.staff, list(staff))).total, 0);
  assert.equal(
    (await db.run("select * from support_private_v1.receipts")).rowCount,
    0,
  );
  for (const [language, body] of Object.entries({
    ar: "لدي سؤال عن هذا المنتج",
    nl: "Heeft dit product twee standen?",
    fr: "Merci pour votre réponse.\nÀ bientôt.",
    de: "Wann erhalte ich die Nachricht?",
    en: "Can you help me sign in?",
  })) {
    await ok(db, U.buyer, { ...a, key: randomUUID(), language, body });
  }
});

test("totals, pagination and subsequent pages use the same permission predicate as the detail", async (t) => {
  const db = await ready(t);
  for (let i = 0; i < 27; i++)
    await ok(
      db,
      U.buyer,
      first(buyer, {
        kind: "general",
        topic: "account",
        body: "Een vraag over een beveiligde aankoop " + (i + 1),
      }),
    );
  const ids = new Set();
  for (const [page, size] of [
    [0, 12],
    [1, 12],
    [2, 3],
    [3, 0],
  ]) {
    const book = await ok(db, U.staff, list(staff, true, page));
    assert.equal(book.page, page);
    assert.equal(book.total, 27);
    assert.equal(book.pending, 27);
    assert.equal(book.items.length, size);
    assert.doesNotMatch(
      JSON.stringify(book),
      /beveiligde aankoop|events|revision|details/,
    );
    for (const x of book.items) {
      ids.add(x.ticket);
      assert.equal(
        (await ok(db, U.staff, read(staff, x.ticket))).events.length,
        1,
      );
    }
  }
  assert.equal(ids.size, 27);
  assert.equal((await ok(db, U.buyer, list(buyer, true))).pending, 0);
  assert.equal((await ok(db, U.other, list(buyer))).total, 0);
  for (const page of [-1, 0.5, "0", 1000000, null])
    await no(db, U.buyer, list(buyer, false, page), "invalid");
});

test("a reviewer sees the shop before choosing a service prompt, the buyer sees no workspace and revision tokens stay separate", async (t) => {
  const db = await ready(t);
  const a = await ok(db, U.buyer, await sourceOpen(db));
  const review = await ok(db, U.staff, read(staff, a.ticket));
  assert.deepEqual(review.workspace, {
    organisation: "Linde Groep",
    name: "Linde West",
    code: C.shop.slice(-8),
  });
  await ok(db, U.staff, act(staff, review, "consult", { prompt: "contents" }));
  const owner = await ok(db, U.buyer, read(buyer, a.ticket));
  const target = (await ok(db, U.seller, list(shop, true))).items[0];
  const worker = await ok(db, U.seller, read(shop, target.ticket));
  assert.equal(owner.workspace, null);
  assert.equal(worker.workspace, null);
  assert.notEqual(worker.revision, owner.revision);
  await no(
    db,
    U.seller,
    act(shop, { ...worker, revision: owner.revision }, "reply", {
      body: shopText,
    }),
    "stale",
  );
  const reply = await ok(
    db,
    U.seller,
    act(shop, worker, "reply", { body: shopText }),
  );
  assert.equal(
    (await ok(db, U.seller, read(shop, target.ticket))).revision,
    reply.revision,
  );
  assert.notEqual(
    (await ok(db, U.buyer, read(buyer, a.ticket))).revision,
    reply.revision,
  );
  const privateQuestion = await ok(
    db,
    U.seller,
    first(merchant, {
      kind: "merchant",
      topic: "payout",
      body: "Wanneer staat mijn overzicht klaar?",
    }),
  );
  assert.equal(
    (await ok(db, U.service, read(agents, privateQuestion.ticket))).workspace
      .name,
    "Linde West",
  );
});

test("after a role is revoked while a command waits no stale write survives", async (t) => {
  const db = await ready(t);
  const opened = await ok(db, U.buyer, await sourceOpen(db));
  const answer = await ok(
    db,
    U.staff,
    act(staff, opened, "answer", { body: response }),
  );
  const request = act(buyer, answer, "reply", {
    body: "Er is nog iets onduidelijk.",
  });
  const owner = await db.pool.connect();
  let pending;
  try {
    await owner.query("begin");
    await owner.query(
      "select id from support_private_v1.tickets where id=$1 for update",
      [opened.ticket],
    );
    const start = Promise.withResolvers();
    pending = db.as(U.buyer, (c) => {
      start.resolve(c.processID);
      return rpc(c, U.buyer, request);
    });
    const pid = await start.promise;
    let waited = false;
    for (let i = 0; i < 80 && !waited; i++)
      waited = (
        await db.run(
          "select $1::integer=any(pg_blocking_pids($2::integer)) as waited",
          [owner.processID, pid],
        )
      ).rows[0].waited;
    assert.ok(waited);
    await owner.query(
      "delete from public.user_roles where user_id=$1 and role='buyer'",
      [U.buyer],
    );
    await owner.query("commit");
  } finally {
    await owner.query("rollback");
    owner.release();
  }
  const result = await pending;
  assert.equal(result.status, "denied");
  assert.equal(
    (
      await db.run("select * from support_private_v1.events where ticket=$1", [
        opened.ticket,
      ])
    ).rowCount,
    2,
  );
});

test("closing before the shop replies ends the task without revealing any buyer activity", async (t) => {
  const db = await ready(t);
  const a = await ok(db, U.buyer, await sourceOpen(db));
  await ok(db, U.staff, act(staff, a, "consult", { prompt: "contents" }));
  const pending = (await ok(db, U.seller, list(shop, true))).items[0];
  const old = await ok(db, U.seller, read(shop, pending.ticket));
  const closed = await ok(
    db,
    U.buyer,
    act(buyer, await ok(db, U.buyer, read(buyer, a.ticket)), "close"),
  );
  await no(db, U.seller, act(shop, old, "reply", { body: shopText }), "stale");
  const after = await ok(db, U.seller, read(shop, pending.ticket));
  assert.deepEqual(after.events, old.events);
  assert.equal(after.updatedAt, old.updatedAt);
  assert.equal(after.state, "readOnly");
  assert.deepEqual(after.actions, []);
  assert.equal(
    (await ok(db, U.staff, read(staff, closed.ticket))).state,
    "closed",
  );
});

test("replies keep a final platform answer and a customer close available at the conversation limit", async (t) => {
  const db = await ready(t);
  let receipt = await ok(db, U.buyer, await sourceOpen(db));
  for (let i = 0; i < 18; i++) {
    receipt = await ok(
      db,
      U.staff,
      act(staff, receipt, "answer", { body: response }),
    );
    receipt = await ok(
      db,
      U.buyer,
      act(buyer, receipt, "reply", { body: "Er is nog iets onduidelijk." }),
    );
  }
  const last = await ok(db, U.staff, read(staff, receipt.ticket));
  assert.equal(last.events.length, 37);
  assert.deepEqual(last.actions, ["answer"]);
  await no(db, U.staff, act(staff, last, "consult", { prompt: "dispatch" }));
  const answer = await ok(
    db,
    U.staff,
    act(staff, last, "answer", { body: response }),
  );
  const owner = await ok(db, U.buyer, read(buyer, answer.ticket));
  assert.deepEqual(owner.actions, ["close"]);
  await ok(db, U.buyer, act(buyer, owner, "close"));
  assert.equal(
    (await ok(db, U.staff, read(staff, answer.ticket))).events.length,
    39,
  );
  const second = await ok(db, U.buyer, await sourceOpen(db));
  assert.notEqual(second.ticket, answer.ticket);
});

test("a second thread cannot use a retired merchant binding or reveal contact data from a historic title", async (t) => {
  const db = await ready(t);
  await db.run(
    "update public.order_items set title='Vraag hulp bij eigenaar@example.invalid' where id=$1",
    [C.unbound],
  );
  const c = await ok(db, U.buyer, await sourceOpen(db, "order", C.unbound));
  assert.equal(
    (await ok(db, U.staff, read(staff, c.ticket))).source.title,
    null,
  );
  await db.run(
    "update public.company_members set status='removed' where user_id=$1",
    [U.affiliate],
  );
  const main = await ok(db, U.buyer, await sourceOpen(db));
  await no(db, U.affiliate, read(staff, main.ticket));
  await db.run(
    "update support_private_v1.bindings set active=false where ref=$1",
    [C.line],
  );
  const agent = await ok(db, U.staff, read(staff, main.ticket));
  assert.equal(agent.workspace, null);
  assert.deepEqual(agent.actions, ["answer"]);
  await no(db, U.staff, act(staff, main, "consult", { prompt: "contents" }));
});
