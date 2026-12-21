import assert from "node:assert/strict";
import test from "node:test";
import {
  createDesk,
  dispatch,
  command,
  saveDesk,
  restoreDesk,
  simulateProof,
  experiment,
  statement,
  usage,
  available,
  reserved,
  stockReport,
  serial,
  findMatch,
  pending,
  csvPreview,
  csvExample,
  invoiceFor,
  flow,
  who,
  commission,
  experimentStart,
} from "../src/workflows.mjs";
const step = (s, k, p = {}, at = s.at) => dispatch(s, command(s, k, p, at));
const sale = (s, id) => s.orders.find((o) => o.id === id);
const product = (s, sku) => s.products.find((p) => p.sku === sku);

test("only the correct company can edit an offer, without altering a paid order or overbooking", () => {
  const s = createDesk("noord");
  assert.equal(s.orders.filter(pending).length, 9);
  const parcel = sale(s, "BV-N-1001"),
    sku = parcel.sku,
    p = product(s, sku);
  assert.equal(findMatch(s, p.gtin).sku, sku);
  assert.equal(findMatch(s, "0" + p.gtin).sku, sku);
  assert.equal(findMatch(s, sku.toLowerCase()).sku, sku);
  assert.equal(serial(p.gtin), "0" + p.gtin);
  assert.ok(reserved(s, p) >= parcel.qty);
  const details = {
    sku,
    priceCents: 1899,
    stock: reserved(s, p) + 1,
    state: "live",
    service: "standard",
  };
  const edit = command(s, "edit", details);
  const next = dispatch(s, edit);
  assert.equal(available(next, product(next, sku)), 1);
  assert.equal(sale(next, parcel.id).priceCents, parcel.priceCents);
  assert.notEqual(p.priceCents, 1899);
  assert.equal(dispatch(next, edit), next);
  assert.throws(() => dispatch(createDesk("linde"), edit), /scope/);
  assert.throws(
    () => step(s, "edit", { ...details, stock: reserved(s, p) - 1 }),
    /heldStock/,
  );
  for (const priceCents of [-1, 0, 1.3, 1e11, NaN, "1500"])
    assert.throws(() => step(s, "edit", { ...details, priceCents }), /price/);
  assert.throws(
    () => step(s, "edit", { ...details, gtin: "0206400000231" }),
    /fields/,
  );
  assert.throws(
    () => dispatch(next, command(s, "edit", { ...details, priceCents: 2299 })),
    /stale/,
  );
});

test("GTIN matches before creation, a pack is immutable and missing evidence never becomes a live offer", () => {
  const s = createDesk("noord");
  const p = s.products[0];
  const row = {
    sku: "EX-30",
    gtin: "0206400000309",
    pack: 2,
    title: "Proefset",
    priceCents: 1495,
    stock: 6,
    service: "standard",
    safety: true,
  };
  const next = step(s, "create", row);
  assert.equal(findMatch(next, row.gtin).state, "review");
  assert.throws(
    () =>
      step(next, "edit", {
        sku: row.sku,
        priceCents: 1395,
        stock: 3,
        service: "standard",
        state: "live",
      }),
    /needsReview/,
  );
  for (const gtin of [p.gtin, "0" + p.gtin])
    assert.throws(() => step(s, "create", { ...row, gtin }), /match/);
  assert.throws(() => step(s, "create", { ...row, sku: p.sku }), /match/);
  for (const gtin of [
    12345678,
    "8400000000120",
    "00000000",
    "2.064e11",
    " 0206400000309",
    "0206400000309 ",
  ])
    assert.throws(() => step(s, "create", { ...row, gtin }), /gtin/);
  assert.throws(() => step(s, "create", { ...row, safety: false }), /safety/);
  assert.throws(
    () => step(s, "create", { ...row, title: "a@test.invalid" }),
    /title/,
  );
});

test("semicolon imports report line numbers, are atomic, revalidate the shop and can be undone once", () => {
  const s = createDesk("noord");
  const csv = csvExample(s);
  const proposal = csvPreview(s, csv);
  assert.equal(proposal.errors.length, 0);
  assert.equal(proposal.rows.length, 2);
  const { sku, gtin } = proposal.rows[0];
  const duplicate = csv.split("\n")[1];
  const bad = csvPreview(
    s,
    [
      csv,
      duplicate,
      duplicate.replace(gtin, "8400000000120"),
      "=2+1;123;1;2;3",
    ].join("\n"),
  );
  assert.deepEqual(
    bad.errors.map((x) => x.line),
    [4, 5, 6],
  );
  assert.throws(
    () => step(s, "import", { csv: csv + "\n" + duplicate }),
    /invalidBatch/,
  );
  assert.throws(
    () => step(s, "import", { csv: csv.replace(";1;", ";2;") }),
    /invalidBatch/,
  );
  const request = command(s, "import", { csv });
  const after = dispatch(s, request);
  assert.notDeepEqual(product(after, sku), product(s, sku));
  assert.equal(dispatch(after, request), after);
  assert.throws(() => dispatch(createDesk("linde"), request), /scope/);
  assert.ok(csvPreview(createDesk("linde"), csv).errors.length > 0);
  assert.deepEqual(step(after, "undo").products, s.products);
  assert.throws(() => step(step(after, "undo"), "undo"), /stale/);
  assert.throws(
    () => step(step(after, "pick", { ids: ["BV-N-1001"] }), "undo"),
    /stale/,
  );
  assert.match(stockReport(s), /sku;gtin;pack;/);
});

test("packing, group labels and pickup evidence cannot create duplicate charges or seller-confirmed delivery", () => {
  let s = createDesk("noord");
  const ids = ["BV-N-1001", "BV-N-1002"];
  const first = sale(s, ids[0]),
    p = product(s, first.sku);
  const before = available(s, p);
  assert.throws(() => step(s, "pack", { ids }), /stage/);
  assert.throws(() => step(s, "pick", { ids: [...ids, ids[0]] }), /selection/);
  for (const op of ["pick", "pack", "label"]) {
    const req = command(s, op, { ids });
    s = dispatch(s, req);
    assert.equal(dispatch(s, req), s);
  }
  assert.equal(sale(s, ids[0]).handedAt, null);
  assert.equal(sale(s, ids[0]).receivedAt, null);
  assert.equal(flow(s, ids[0]).shippingCents, 0);
  const key = sale(s, ids[0]).tracking;
  s = step(s, "handOver", { ids });
  assert.equal(sale(s, ids[0]).tracking, key);
  assert.equal(available(s, product(s, p.sku)), before);
  assert.equal(product(s, p.sku).stock, p.stock - first.qty);
  assert.equal(flow(s, ids[0]).shippingCents, 630);
  assert.throws(() => step(s, "handOver", { ids }), /stage/);
  assert.throws(() => step(s, "delivered", { id: ids[0] }), /unknown/);
  s = simulateProof(s, ids[0], "ready", s.at);
  assert.equal(flow(s, ids[0]).week, null);
  assert.throws(() => simulateProof(s, ids[0], "home", s.at), /stage/);
  s = simulateProof(s, ids[0], "collection", Date.parse("2026-12-20T22:59Z"));
  s = simulateProof(s, ids[1], "home", Date.parse("2026-12-20T23:00Z"));
  assert.equal(flow(s, ids[0]).week.due, "2026-12-30");
  assert.equal(flow(s, ids[1]).week.due, "2027-01-06");
  assert.throws(() => simulateProof(s, ids[0], "collection", s.at), /stage/);
  assert.throws(() => step(s, "pick", { ids: ["BV-L-1001"] }), /selection/);
  assert.deepEqual(restoreDesk("noord", saveDesk(s)), s);
});

test("the EUR 100 Wednesday excludes a EUR 50 ticket on a previously paid order until an eligible expiry", () => {
  assert.equal(experiment("none").upcomingCents, 10000);
  assert.equal(experiment("open").next, "2026-12-16");
  assert.equal(experiment("open").upcomingCents, 5000);
  assert.equal(experiment("open", 19).upcomingCents, 5000);
  const released = experiment("open", 20);
  assert.equal(released.upcomingCents, 10000);
  assert.equal(released.expiredCents, 5000);
  assert.equal(experiment("open", 21).upcomingCents, 10000);
  for (const state of ["transit", "dispute", "credited"]) {
    const held = experiment(state, 20);
    assert.equal(held.upcomingCents, 5000);
    assert.equal(held.heldCents, state === "credited" ? 0 : 5000);
    assert.equal(held.creditedCents, state === "credited" ? 5000 : 0);
  }
});
test("a confirmed receipt does not restock, a reasoned escalation holds and a credit links one original", () => {
  const seed = createDesk();
  const ticket = seed.returns[0],
    id = ticket.id;
  const decide = (s, choice = "refund", explanation = null) =>
    step(s, "decision", { id, choice, explanation });
  const initial = statement(seed);
  assert.throws(() => decide(seed), /stage/);
  const moving = step(seed, "inTransit", { id });
  const late = seed.at + 21 * 86400000;
  assert.equal(
    statement(moving, late).claims.find((c) => c.id === id).status,
    "transit",
  );
  assert.throws(() => step(seed, "receive", { id }, late), /stage/);
  const received = step(moving, "receive", { id }, late);
  assert.throws(() => decide(received), /stage/);
  const inspected = step(received, "inspect", { id, condition: "damaged" });
  assert.throws(() => decide(inspected, "decline"), /reason/);
  const disputed = decide(inspected, "decline", "damage");
  assert.equal(
    statement(disputed).claims.find((c) => c.id === id).status,
    "dispute",
  );
  assert.equal(disputed.credits.length, 0);
  for (const action of ["replace", "repair"])
    assert.ok(statement(decide(inspected, action, "customerRequest")).blocked);
  const result = decide(inspected);
  assert.equal(result.credits.length, 1);
  assert.equal(result.credits[0].original, invoiceFor(seed, ticket.order).id);
  assert.equal(result.credits[0].ticket, id);
  assert.equal(
    statement(result).heldCents,
    initial.heldCents - ticket.amountCents,
  );
  assert.equal(statement(result).creditedCents, ticket.amountCents);
  assert.equal(statement(result).restoredCents, commission(ticket.amountCents));
  assert.deepEqual(result.products, seed.products);
  assert.deepEqual(usage(result), usage(inspected));
  assert.throws(() => decide(result), /stage/);
});
test("invoice delegation is voluntary, a repeated issue, own document and credit never change the weekly count", () => {
  const s = createDesk(),
    id = s.orders[0].id;
  assert.equal(usage(s).weeks[0].quantity, 10);
  const payload = { id, mode: "delegated" };
  assert.throws(() => step(s, "issue", payload), /consent/);
  const consent = step(s, "consent", { delegated: true });
  const cmd = command(consent, "issue", payload);
  const issued = dispatch(consent, cmd);
  assert.equal(usage(issued).weeks[0].quantity, 11);
  assert.equal(usage(issued).weeks[0].feeCents, 7);
  assert.equal(dispatch(issued, cmd), issued);
  assert.throws(() => step(issued, "issue", payload), /invoiceExists/);
  assert.throws(
    () => step(issued, "issue", { id, mode: "own" }),
    /invoiceExists/,
  );
  assert.deepEqual(statement(issued), statement(s));
  const own = step(issued, "issue", { id: s.orders[1].id, mode: "own" });
  assert.deepEqual(usage(own), usage(issued));
  const after = step(
    own,
    "issue",
    { id: s.orders[3].id, mode: "delegated" },
    Date.parse("2026-12-20T23:00Z"),
  );
  assert.deepEqual(
    usage(after).weeks.map((w) => [w.quantity, w.feeCents]),
    [
      [1, 0],
      [11, 7],
    ],
  );
  assert.equal(usage(createDesk("linde")).weeks[0].quantity, 10);
  assert.deepEqual(restoreDesk("noord", saveDesk(after)), after);
});
test("manual return needs the original parcel, and restocking or crediting without inspection is impossible", () => {
  let s = createDesk();
  const id = "BV-N-1001";
  const request = { id, reason: "size", qty: 1 };
  assert.throws(() => step(s, "openReturn", request), /stage/);
  for (const k of ["pick", "pack", "label", "handOver"])
    s = step(s, k, { ids: [id] });
  s = simulateProof(s, id, "home");
  assert.throws(() => step(s, "openReturn", { ...request, qty: 2 }), /stage/);
  const prior = statement(s).heldCents;
  s = step(s, "openReturn", request);
  assert.throws(() => step(s, "openReturn", request), /duplicate/);
  assert.equal(statement(s).heldCents, prior + sale(s, id).priceCents);
  const ticket = { id: s.returns[0].id };
  s = step(s, "receive", ticket);
  s = step(s, "inspect", { ...ticket, condition: "sealed" });
  const decision = { ...ticket, choice: "refund", explanation: null };
  assert.throws(() => step(s, "decision", decision), /missingInvoice/);
  s = step(s, "issue", { id, mode: "own" });
  s = step(s, "decision", decision);
  assert.equal(statement(s).heldCents, prior);
  assert.equal(s.credits[0].original, invoiceFor(s, id).id);
});

test("platform briefs, seller support, onboarding and local recovery stay partitioned", () => {
  let s = createDesk();
  const { id } = s.messages[0];
  const reply = (message) => step(s, "reply", { id, message });
  for (const message of [
    "send to a@invalid.test",
    "via +31 6 0000 0000",
    "www.example.invalid",
    "a (at) example (dot) de",
    "contact x＠test．nl",
  ])
    assert.throws(() => reply(message), /contactBlocked/);
  s = reply("Dit pakket is al aan de vervoerder gegeven.");
  assert.equal(s.messages[0].state, "waitingPlatform");
  assert.throws(() => reply("Please confirm again"), /stage/);
  s = step(s, "ask", {
    topic: "delivery",
    message: "Controleer de laatste scan van mijn pakket.",
  });
  assert.equal(s.messages[0].channel, "merchant");
  assert.ok(
    !JSON.stringify(s.messages).match(/@|email|address|phone|customerName/i),
  );
  assert.throws(() => step(s, "submit"), /incomplete/);
  for (const field of ["logo", "bank", "tax", "returnsAddress", "contact"])
    s = step(s, "register", { field });
  assert.throws(
    () => step(s, "register", { field: "bank", iban: "DE0000000000" }),
    /fields/,
  );
  s = step(s, "submit");
  assert.equal(s.submitted, true);
  const text = saveDesk(s);
  assert.equal(text.includes("approved"), false);
  assert.deepEqual(restoreDesk(s.shop, text), s);
  assert.throws(() => restoreDesk("mare", text), /scope/);
  assert.throws(
    () => restoreDesk(s.shop, text.replace("sample-co-1", "sample-co-2")),
    /scope/,
  );
  assert.throws(
    () => restoreDesk(s.shop, text.replace('"revision":0', '"revision":2')),
    /stale/,
  );
  assert.throws(
    () =>
      restoreDesk(s.shop, text.replace('"kind":"reply"', '"kind":"__proto__"')),
    /unknown/,
  );
  assert.throws(
    () => step(s, "member", { role: "admin", enabled: true }),
    /fields/,
  );
  assert.throws(() => who("constructor"), /scope/);
  assert.throws(() => step(s, "submit", {}, experimentStart - 1), /clock/);
});
