/** A deliberately simulated inventory receiver. Runs only inside a disposable test directory. */
import { demoProduct } from "../../packages/markets/demo-product.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { backup, DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { setImmediate as yieldTurn } from "node:timers/promises";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { SimulatedPaymentProvider } from "../../packages/commerce-server/payment-provider.mjs";
import { checkout } from "./_payments-support.mjs";

function inventory(db, company) {
  const known = (key) =>
    db
      .prepare("SELECT evidence FROM results WHERE id=? AND company=?")
      .get(key, company)?.evidence;
  const api = {
    mode: "test",
    durableIdempotency: true,
    loseResponse: false,
    availability: async () => ({
      "TEST-C1": db
        .prepare("SELECT available FROM stock WHERE company=?")
        .get(company).available,
    }),
    lookup: async (e) => {
      const prior = known(e.command_id);
      return prior
        ? { kind: "found", evidence: JSON.parse(prior) }
        : { kind: "absent", authoritative: true };
    },
    execute: async (e) => {
      await yieldTurn();
      assert.equal(e.company_id, company);
      const id = e.command_id;
      const previous = known(id);
      if (previous) return JSON.parse(previous);
      assert.ok(
        e.payload.lines.every(
          (l) => l.company === company && l.skuId === "TEST-C1",
        ),
      );
      const units = e.payload.lines.reduce(
        (sum, l) => sum + l.quantity * l.packQuantity,
        0,
      );
      db.exec("BEGIN IMMEDIATE");
      let result;
      try {
        let accepted = true;
        if (e.operation === "reserve")
          accepted = !!db
            .prepare(
              "UPDATE stock SET available=available-? WHERE company=? AND available>=?",
            )
            .run(units, company, units).changes;
        if (e.operation === "cancel")
          db.prepare(
            "UPDATE stock SET available=available+? WHERE company=?",
          ).run(units, company);
        const reference = "SYNTHETIC-" + id;
        result = {
          company,
          commandId: id,
          status: accepted ? "completed" : "rejected",
          references: accepted ? [reference] : [],
          native: { reference },
        };
        db.prepare("INSERT INTO results VALUES (?,?,?,?)").run(
          id,
          company,
          e.operation,
          JSON.stringify(result),
        );
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      if (api.loseResponse) {
        api.loseResponse = false;
        throw Error("Lost simulated response");
      }
      return result;
    },
  };
  return api;
}

function laboratory(t, size, quantity) {
  const dir = mkdtempSync(join(tmpdir(), "borvat-companies-"));
  writeFileSync(join(dir, ".borvat-synthetic-only"), "");
  const stock = new DatabaseSync(join(dir, "fake-warehouse.sqlite"));
  stock.exec(`
   CREATE TABLE stock(company TEXT PRIMARY KEY,available INTEGER NOT NULL CHECK(available>=0));
   CREATE TABLE results(id TEXT PRIMARY KEY,company TEXT NOT NULL,action TEXT NOT NULL,evidence TEXT NOT NULL);
 `);
  const sellers = Array.from({ length: size }, (_, i) => ({
    id: "seller-" + (i + 1),
    name: "Test Shop " + (i + 1),
    company: "COMPANY-" + (i + 1),
  }));
  const actors = sellers.map(({ id }) => ({
    id,
    email: id + "@example.test",
    role: "seller",
    seller: id,
    password: randomUUID(),
  }));
  const manager = {
    id: "operator",
    email: "operator@example.test",
    password: randomUUID(),
    role: "admin",
  };
  const offers = sellers.map(({ id }, i) => ({
    id: "offer-" + (i + 1),
    seller: id,
    product: "same-product",
    sku: "TEST-C1",
    price: 2000,
    pack: 1,
    info: { title: "Example", variant: "Standard" },
  }));
  const receivers = Object.fromEntries(
    sellers.map(({ company }) => {
      stock.prepare("INSERT INTO stock VALUES (?,?)").run(company, quantity);
      return [company, inventory(stock, company)];
    }),
  );
  const createStore = (file = "shop.sqlite") =>
    new CommerceStore({ path: join(dir, file), receivers });
  const store = createStore();
  store.bootstrap({
    products: ["same-product"].map(demoProduct),
    sellers,
    users: [manager, ...actors],
    offers,
  });
  const login = (actor) =>
    store.login(actor.email, actor.password, null, actor.id).token;
  const admin = login(manager);
  const lab = {
    store,
    admin,
    actors,
    sellers,
    offers,
    receivers,
    stock,
    login,
    async restoreBackup() {
      const file = "restored.sqlite";
      await backup(lab.store.db, join(dir, file));
      lab.store.close();
      lab.store = createStore(file);
      assert.equal(
        lab.store.db.prepare("PRAGMA integrity_check").get().integrity_check,
        "ok",
      );
      assert.deepEqual(
        lab.store.db.prepare("PRAGMA foreign_key_check").all(),
        [],
      );
    },
    restart() {
      lab.store.close();
      lab.store = createStore();
    },
  };
  t.after(() => {
    lab.store.close();
    stock.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return lab;
}

test("seven companies can sell one SKU independently with no special branch for company seven", async (t) => {
  const h = laboratory(t, 7, 10);
  const { store, admin, sellers, offers } = h;
  const tokens = h.actors.map(h.login);
  const buyer = store.createSession().token;
  assert.equal(store.catalog().length, 0);
  for (const [index, s] of sellers.entries()) {
    const seller = tokens[index],
      offer = offers[index];
    store.approve(admin, s.id, "approved");
    assert.equal(store.catalog().length, index + 1);
    assert.deepEqual(
      store.operatorOffers(seller).map((o) => o.id),
      [offer.id],
    );
    const edit = store.setPrice(seller, offer.id, 2500 + index, 1);
    const draft = store.submitOffer(seller, offer.id, edit.version);
    assert.equal(store.catalog().length, index);
    store.reviewOffer(admin, offer.id, draft.version, "publish");
  }
  const lines = offers.map((o) => ({ offerId: o.id, quantity: 1 }));
  const quote = await store.quote(buyer, { lines });
  assert.equal(quote.totalCents, 17521);
  const order = store.place(buyer, {
    quoteId: quote.id,
    checkout,
    idempotencyKey: "seven-portions",
  });
  const reserved = await store.reserveOrder(buyer, order.id);
  assert.equal(reserved.portions.length, 7);
  assert.ok(reserved.portions.every((p) => p.state === "reserved"));
  store.simulatePayment(admin, order.id, {
    eventId: "seven-test-payment",
    status: "succeeded",
    reference: "SYNTHETIC",
  });
  for (const [index, token] of tokens.entries()) {
    const [portion] = store.list(token);
    assert.equal(portion.lines.length, 1);
    assert.equal(portion.portions.length, 1);
    assert.equal(portion.portions[0].company, sellers[index].company);
    assert.equal(portion.totalCents, 2500 + index);
    await store.executePortion(token, order.id, sellers[index].id, "pick");
    const stock = await h.receivers[sellers[index].company].availability();
    assert.equal(stock["TEST-C1"], 9);
  }
  assert.equal(
    store.order(buyer, order.id).portions.filter((p) => p.state === "picked")
      .length,
    7,
  );
  assert.equal(
    h.stock
      .prepare("SELECT COUNT(*) AS n FROM results WHERE action='reserve'")
      .get().n,
    7,
  );
  store.approve(admin, "seller-7", "suspended");
  assert.equal(store.catalog().length, 6);
  assert.equal(store.order(buyer, order.id).totalCents, 17521);
});

test("100 overlapping holds for a single simulated unit give one reservation and one release", async (t) => {
  const h = laboratory(t, 1, 1);
  const { store, admin } = h;
  store.approve(admin, "seller-1", "approved");
  const lines = [{ offerId: "offer-1", quantity: 1 }];
  const inputs = await Promise.all(
    Array.from({ length: 100 }, async (_, i) => {
      const owner = store.createSession().token;
      const quote = await store.quote(owner, { lines });
      return {
        owner,
        id: store.place(owner, {
          quoteId: quote.id,
          checkout,
          idempotencyKey: "last-" + i,
        }).id,
      };
    }),
  );
  const held = await Promise.all(
    inputs.map(async (input) => ({
      ...input,
      order: await store.reserveOrder(input.owner, input.id),
    })),
  );
  const winners = held.filter((r) => r.order.portions[0].state === "reserved");
  assert.equal(winners.length, 1);
  const [winner] = winners;
  const losers = held.filter(
    (r) => r.order.portions[0].state === "reservation_rejected",
  );
  assert.equal(losers.length, 99);
  assert.equal((await h.receivers["COMPANY-1"].availability())["TEST-C1"], 0);
  await assert.rejects(
    store.quote(winner.owner, { lines }),
    /INSUFFICIENT_STOCK/,
  );
  assert.throws(
    () =>
      store.simulatePayment(admin, losers[0].id, {
        eventId: "not-held",
        reference: "TEST",
        status: "succeeded",
      }),
    /RESERVATION_NOT_CONFIRMED/,
  );
  // Every buyer tries to pay. Only a confirmed hold may reach the simulated provider.
  const provider = new SimulatedPaymentProvider({
    webhookSecret: randomUUID(),
  });
  const intent = t.mock.method(provider, "createIntent");
  const starts = await Promise.allSettled(
    inputs.map(({ owner, id }) => store.startPayment(owner, id, provider)),
  );
  const paidStarts = starts.filter((s) => s.status === "fulfilled");
  assert.equal(paidStarts.length, 1);
  assert.equal(paidStarts[0].value.id, winner.id);
  for (const reject of starts.filter((s) => s.status === "rejected"))
    assert.match(reject.reason.message, /RESERVATION_NOT_CONFIRMED/);
  const retryStart = await store.startPayment(
    winner.owner,
    winner.id,
    provider,
  );
  assert.equal(retryStart.payment.status, "pending");
  assert.equal(intent.mock.callCount(), 1);
  assert.equal(intent.mock.calls[0].arguments[0].amountCents, 2495);
  t.diagnostic(
    JSON.stringify({
      attempts: inputs.length,
      held: winners.length,
      rejected: losers.length,
      warehouseAfterHolds: (await h.receivers["COMPANY-1"].availability())[
        "TEST-C1"
      ],
      simulatedIntentCalls: intent.mock.callCount(),
    }),
  );
  const reference = retryStart.payment.reference;
  provider.settle(reference, "cancelled");
  const event = {
    eventId: "synthetic-last-void",
    orderId: winner.id,
    ...(await provider.fetchStatus(reference)),
  };
  const { rawBody, headers } = provider.signedWebhook(event);
  store.applyProviderWebhook(provider, rawBody, headers);
  const retry = await store.reserveOrder(winner.owner, winner.id);
  assert.equal(retry.portions[0].state, "reserved");
  await Promise.all([
    store.cancelUnpaid(winner.owner, winner.id),
    store.cancelUnpaid(winner.owner, winner.id),
  ]);
  assert.equal(
    h.stock
      .prepare("SELECT COUNT(*) AS n FROM results WHERE action='cancel'")
      .get().n,
    1,
  );
  assert.equal((await h.receivers["COMPANY-1"].availability())["TEST-C1"], 1);
  assert.equal(
    store.order(winner.owner, winner.id).portions[0].state,
    "cancelled",
  );
  assert.ok(await store.quote(winner.owner, { lines }));
});

test("lost reservation response is recovered from the independent simulated receiver after reopening the order database", async (t) => {
  const h = laboratory(t, 1, 1);
  h.store.approve(h.admin, "seller-1", "approved");
  const owner = h.store.createSession().token,
    receiver = h.receivers["COMPANY-1"];
  const quote = await h.store.quote(owner, {
    lines: [{ offerId: "offer-1", quantity: 1 }],
  });
  const body = { quoteId: quote.id, checkout, idempotencyKey: "lost-hold" };
  const { id } = h.store.place(owner, body);
  receiver.loseResponse = true;
  const waiting = await h.store.reserveOrder(owner, id);
  assert.equal(waiting.portions[0].state, "pending_reservation");
  assert.equal((await receiver.availability())["TEST-C1"], 0);
  h.restart();
  assert.equal(h.store.place(owner, body).id, id);
  const retry = await h.store.reserveOrder(owner, id);
  assert.equal(retry.portions[0].state, "reserved");
  assert.equal(
    h.stock
      .prepare("SELECT COUNT(*) AS n FROM results WHERE action='reserve'")
      .get().n,
    1,
  );
  assert.equal(
    h.store.db
      .prepare(
        "SELECT dispatches FROM channel_commands WHERE operation='reserve'",
      )
      .get().dispatches,
    1,
  );
});

test("restoring a WAL snapshot after a lost receiver response retains the quote, owner and pending command", async (t) => {
  const lab = laboratory(t, 2, 3);
  for (const seller of lab.sellers)
    lab.store.approve(lab.admin, seller.id, "approved");
  const owner = lab.store.createSession().token;
  const quote = await lab.store.quote(owner, {
    lines: lab.offers.map((o) => ({ offerId: o.id, quantity: 2 })),
  });
  const body = {
    quoteId: quote.id,
    checkout,
    idempotencyKey: "snapshot-checkout",
  };
  const placed = lab.store.place(owner, body);
  lab.receivers["COMPANY-2"].loseResponse = true;
  const waiting = await lab.store.reserveOrder(owner, placed.id);
  assert.ok(waiting.portions.some((p) => p.state === "pending_reservation"));
  const before = lab.store.db
    .prepare("SELECT COUNT(*) AS n FROM audit")
    .get().n;
  await lab.restoreBackup();
  assert.equal(
    lab.store.db.prepare("SELECT COUNT(*) AS n FROM audit").get().n,
    before,
  );
  assert.deepEqual(lab.store.place(owner, body), waiting);
  const recovered = await lab.store.reserveOrder(owner, placed.id);
  assert.equal(recovered.totalCents, 8000);
  assert.ok(recovered.portions.every((p) => p.state === "reserved"));
  assert.equal(lab.store.list(owner).length, 1);
  assert.equal(
    lab.stock
      .prepare("SELECT COUNT(*) AS n FROM results WHERE action='reserve'")
      .get().n,
    2,
  );
  assert.equal(
    lab.store.db
      .prepare(
        "SELECT SUM(dispatches) AS n FROM channel_commands WHERE operation='reserve'",
      )
      .get().n,
    2,
  );
  for (const receiver of Object.values(lab.receivers))
    assert.equal((await receiver.availability())["TEST-C1"], 1);
  await lab.store.cancelUnpaid(owner, placed.id);
  for (const receiver of Object.values(lab.receivers))
    assert.equal((await receiver.availability())["TEST-C1"], 3);
});
