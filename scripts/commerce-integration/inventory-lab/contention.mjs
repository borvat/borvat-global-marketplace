// Real, independent PostgreSQL backends. All data and grants are disposable.
import assert from "node:assert/strict";
import { test } from "node:test";
import { freshPostgres } from "../disposable-postgres.mjs";
import { createSupabaseInventoryReservations } from "../../../packages/commerce-server/inventory-reservations.mjs";
import {
  paymentHarness,
  cart,
  checkout,
} from "../../../tests/commerce-server/_payments-support.mjs";
import {
  stock,
  privacy,
  candidate,
  companyA,
  fixture,
  seed,
} from "./inputs.mjs";

const line = Object.freeze({
  orderId: "order1",
  offerId: "demo-offer-1",
  sellerId: "seller-a",
  productId: "prd_001",
  skuId: "TEST-C1",
  packQuantity: 1,
  quantity: 2,
  expectedPriceCents: 2000,
});
const other = Object.freeze({ ...line, orderId: "order2" });
const east = Object.freeze({
  ...line,
  offerId: "demo-offer-alternative",
  sellerId: "seller-b",
});

async function ready(t) {
  const { pool, close } = await freshPostgres();
  t.after(close);
  for (const sql of [fixture, stock, privacy, candidate, seed])
    await pool.query(sql);
  return pool;
}
async function one(client, sql, params = []) {
  const { rows } = await client.query(sql, params);
  assert.equal(rows.length, 1);
  return rows[0];
}
async function transaction(pool, fn, role = "service_role") {
  assert.ok(["authenticated", "service_role"].includes(role));
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      `set local role ${role}; set local fixture.role='${role}';set local fixture.uid='${companyA}'`,
    );
    const value = await fn(client);
    await client.query("commit");
    return value;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}
async function rpc(client, action, data = line, id = null, ttl = 900) {
  const result = await one(
    client,
    "select public.order_inventory_v2($1,$2::jsonb,$3::uuid,$4) as receipt",
    [action, JSON.stringify(data), id, ttl],
  );
  return result.receipt;
}
const call = (db, ...args) => transaction(db, (c) => rpc(c, ...args));
async function units(db, onHand, held, offer = line.offerId) {
  const state = await one(
    db,
    `select on_hand_quantity as physical, reserved_quantity as held,
    coalesce((select sum(quantity)::int from offer_inventory_reservations r where r.offer_id=s.offer_id and status='active'),0) as active
    from offer_inventory_snapshots s where offer_id=$1`,
    [offer],
  );
  assert.deepEqual(state, { physical: onHand, held, active: held });
}
const visible = async (db, active) =>
  assert.deepEqual(
    await one(
      db,
      "select active from reel_promotion_pauses where offer_id=$1",
      [line.offerId],
    ),
    { active },
  );
// The first connection must own a conflicting lock. Prove it at the
// server before committing. An early rejection cannot count as a race.
async function contend(db, first, second, whileBlocked = async () => {}) {
  const waiting = Promise.withResolvers();
  let incoming;
  let left;
  try {
    left = await transaction(db, async (a) => {
      const value = await first(a);
      incoming = transaction(db, async (b) => {
        waiting.resolve(b.processID);
        return second(b);
      }).then(
        (value) => ({ value }),
        (error) => {
          waiting.reject(error);
          return { error };
        },
      );
      const pid = await waiting.promise;
      assert.notEqual(a.processID, pid);
      let blocked = false;
      const end = performance.now() + 2400;
      do {
        const { lock } = await one(
          db,
          "select $1::integer=any(pg_blocking_pids($2::integer)) as lock",
          [a.processID, pid],
        );
        if (lock) {
          blocked = true;
          break;
        }
        await new Promise(setImmediate);
      } while (performance.now() < end);
      assert.ok(blocked, "verified independent lock wait");
      await whileBlocked(a, pid);
      return value;
    });
  } finally {
    if (incoming) await incoming;
  }
  return { left, ...(await incoming) };
}
function ok(result) {
  assert.ifError(result.error);
  return result.value;
}
function denied(result, reason) {
  assert.ok(result.error);
  assert.match(result.error.message, reason);
}
test("a real last-pack race sells only once, without blocking the other company on the same SKU", async (t) => {
  const db = await ready(t);
  const race = await contend(
    db,
    (a) => rpc(a, "reserve"),
    (b) => rpc(b, "reserve", other),
    async () => {
      const unrelated = await call(db, "reserve", east);
      assert.equal(unrelated.status, "active");
      await units(db, 2, 2, east.offerId);
      await units(db, 2, 0);
    },
  );
  assert.equal(race.left.status, "active");
  denied(race, /out_of_stock/);
  await units(db, 2, 2);
  assert.equal(await call(db, "lookup", other), null);
  await call(db, "release", line, race.left.id);
  await units(db, 2, 0);
  await units(db, 2, 2, east.offerId);
});
test("duplicate reservation and commitment each take the last packs once, cancellation restores once", async (t) => {
  const db = await ready(t);
  let id = null;
  for (const [operation, onHand, held] of [
    ["reserve", 2, 2],
    ["commit", 0, 0],
    ["release", 2, 0],
  ]) {
    const run = (c) => rpc(c, operation, line, id);
    const race = await contend(db, run, run);
    assert.deepEqual(ok(race), race.left);
    id = race.left.id;
    await units(db, onHand, held);
  }
  await visible(db, false);
  assert.deepEqual(
    await one(
      db,
      "select count(*)::int as n from offer_inventory_reservations",
    ),
    { n: 1 },
  );
});
test("either ordering of an in-flight commitment and cancellation ends in a single release", async (t) => {
  const db = await ready(t);
  for (const [start, end] of [
    ["commit", "release"],
    ["release", "commit"],
  ]) {
    const { id } = await call(db, "reserve");
    const result = await contend(
      db,
      (a) => rpc(a, start, line, id),
      (b) => rpc(b, end, line, id),
    );
    assert.equal(
      result.left.status,
      start === "release" ? "released" : "committed",
    );
    assert.equal(ok(result).status, "released");
    await units(db, 2, 0);
  }
});
test("a dead writer rolls back its reservation, pause and key before the next retry", async (t) => {
  const db = await ready(t);
  const client = await db.connect();
  let first;
  try {
    await client.query(
      "begin;set local role service_role;set local fixture.role='service_role'",
    );
    first = await rpc(client, "reserve");
    await units(client, 2, 2);
    await units(db, 2, 0);
  } finally {
    client.release(true);
  }
  const retry = await call(db, "reserve");
  assert.notEqual(retry.id, first.id);
  await units(db, 2, 2);
  assert.deepEqual(
    await one(
      db,
      "select count(*)::int as n from offer_inventory_reservations",
    ),
    { n: 1 },
  );
});

const lockOffer = (client) =>
  one(
    client,
    "select offer_id from offer_inventory_snapshots where offer_id=$1 for update",
    [line.offerId],
  );
async function expireWhileWaiting(db, id, action, data = line) {
  return ok(
    await contend(
      db,
      lockOffer,
      (b) => rpc(b, action, data, action === "commit" ? id : null),
      async (a, pid) => {
        // Place the deadline strictly inside the observed wait. Use database
        // clocks on both sides of the comparison. No timeout or scheduling bet.
        const { started } = await one(
          db,
          "select xact_start::text as started from pg_stat_activity where pid=$1 and wait_event_type='Lock'",
          [pid],
        );
        const guard = await one(
          a,
          `update offer_inventory_reservations
      set expires_at=clock_timestamp() where id=$1 and expires_at>clock_timestamp() and status='active'
      returning expires_at>$2::timestamptz as in_wait`,
          [id, started],
        );
        assert.ok(guard.in_wait);
        assert.ok(
          (
            await one(
              a,
              "select expires_at<clock_timestamp() as elapsed from offer_inventory_reservations where id=$1",
              [id],
            )
          ).elapsed,
        );
      },
    ),
  );
}
test("a commitment delayed past expiry must leave the physical units untouched and resume the promotion", async (t) => {
  const db = await ready(t);
  const { id } = await call(db, "reserve");
  await visible(db, true);
  const result = await expireWhileWaiting(db, id, "commit");
  assert.equal(result.status, "expired");
  assert.equal(result.id, id);
  await units(db, 2, 0);
  await visible(db, false);
  assert.deepEqual(await call(db, "lookup"), result);
  assert.equal((await call(db, "release", line, id)).status, "expired");
});
test("lookup after expiry releases the stale active hold once, including lost-ack recovery", async (t) => {
  const db = await ready(t);
  const { id } = await call(db, "reserve");
  const result = await expireWhileWaiting(db, id, "lookup");
  assert.equal(result.status, "expired");
  await units(db, 2, 0);
  await visible(db, false);
  assert.deepEqual(await call(db, "lookup"), result);
  const next = await call(db, "reserve", other);
  assert.equal(next.status, "active");
  await units(db, 2, 2);
});
for (const [label, target] of [
  ["the same order", line],
  ["a competing order", other],
]) {
  test(
    "an old key that expires during a wait cannot take the stock from " + label,
    async (t) => {
      const db = await ready(t);
      const original = await call(db, "reserve");
      const fresh = await expireWhileWaiting(
        db,
        original.id,
        "reserve",
        target,
      );
      assert.notEqual(fresh.id, original.id);
      assert.equal(fresh.status, "active");
      assert.equal(fresh.order_id, target.orderId);
      assert.deepEqual(await call(db, "lookup", target), fresh);
      assert.deepEqual(
        await call(db, "reserve", target),
        fresh,
        "a replay may not extend the new deadline",
      );
      assert.deepEqual(
        await one(
          db,
          "select status from offer_inventory_reservations where id=$1",
          [original.id],
        ),
        { status: "expired" },
      );
      assert.equal(
        (await call(db, "release", line, original.id)).status,
        "expired",
      );
      await units(db, 2, 2);
    },
  );
}
for (const op of ["reserve", "commit"]) {
  test(
    "a seller link revoked while " +
      op +
      " waits prevents new effects and permits cancellation",
    async (t) => {
      const db = await ready(t);
      const first = op === "commit" ? await call(db, "reserve") : null;
      const race = await contend(
        db,
        lockOffer,
        (b) => rpc(b, op, line, first?.id ?? null),
        async () => {
          await db.query(
            "update seller_commerce_identities set active=false where commerce_seller_id='seller-a'",
          );
        },
      );
      denied(race, /inventory_identity_not_linked/);
      if (first) {
        await units(db, 2, 2);
        assert.equal(
          (await call(db, "release", line, first.id)).status,
          "released",
        );
      }
      await units(db, 2, 0);
      assert.equal((await call(db, "reserve", east)).status, "active");
    },
  );
}

for (const action of ["reserve", "commit"]) {
  test(
    "a pending authority change serializes with " +
      action +
      " even without a competing offer edit",
    async (t) => {
      const db = await ready(t);
      const original = action === "commit" ? await call(db, "reserve") : null;
      const race = await contend(
        db,
        async (a) => {
          await a.query("reset role");
          await a.query(
            "update seller_commerce_identities set active=false where commerce_seller_id='seller-a'",
          );
        },
        (b) => rpc(b, action, line, original?.id ?? null),
      );
      denied(race, /inventory_identity_not_linked/);
      if (original) await call(db, "release", line, original.id);
      await units(db, 2, 0);
    },
  );
}
function edit(db, fields = {}) {
  const values = {
    seller_id: companyA,
    commerce_seller_id: "seller-a",
    product_id: line.productId,
    offer_id: line.offerId,
    sku_id: line.skuId,
    variant_name: "M",
    pack_quantity: 1,
    price_cents: 2000,
    on_hand_quantity: 2,
    offer_state: "published",
    ...fields,
  };
  return transaction(
    db,
    (c) =>
      one(
        c,
        "select (public.upsert_offer_inventory_snapshot($1)).pack_quantity as pack",
        [values],
      ),
    "authenticated",
  );
}
for (const state of ["active", "committed"]) {
  test(
    "an ordinary catalogue edit cannot redirect " +
      state +
      " packs away from the cancellation target",
    async (t) => {
      const db = await ready(t);
      const { id } = await call(db, "reserve");
      const physical = state === "committed" ? 0 : 2;
      if (state === "committed") await call(db, "commit", line, id);
      for (const patch of [
        { pack_quantity: 2 },
        { product_id: "prd_002" },
        { sku_id: "TEST-C2" },
      ]) {
        await assert.rejects(
          edit(db, { ...patch, on_hand_quantity: physical }),
          /inventory_binding_in_use/,
        );
      }
      await assert.rejects(
        db.query("delete from offer_inventory_snapshots where offer_id=$1", [
          line.offerId,
        ]),
        /inventory_binding_in_use/,
      );
      const changed = await edit(db, {
        price_cents: 2199,
        offer_state: "draft",
        on_hand_quantity: physical,
      });
      assert.equal(changed.pack, 1);
      const cancel = await call(db, "release", line, id);
      assert.equal(cancel.price_cents, 2000);
      assert.equal(cancel.status, "released");
      await units(db, 2, 0);
      assert.equal((await edit(db, { pack_quantity: 2 })).pack, 2);
    },
  );
}
test("a changed pack queued behind the first reservation is rejected after the lock is acquired", async (t) => {
  const db = await ready(t);
  const race = await contend(
    db,
    (a) => rpc(a, "reserve"),
    (b) =>
      b.query(
        "update offer_inventory_snapshots set pack_quantity=3 where offer_id=$1",
        [line.offerId],
      ),
  );
  denied(race, /inventory_binding_in_use/);
  await call(db, "release", line, race.left.id);
  await units(db, 2, 0);
});
test("an order line must have eight correctly typed inputs and no extra buyer details", async (t) => {
  const db = await ready(t);
  for (const patch of [
    { orderId: " " },
    { orderId: "x".repeat(256) },
    { orderId: 123 },
    { quantity: "2" },
    { packQuantity: "1" },
    { expectedPriceCents: "2000" },
    { buyerId: null },
    { email: "unused@example.test" },
    { details: {} },
    { quantity: null },
    { skuId: null },
    { orderId: "test\n" },
    { sellerId: "seller-a " },
    { orderId: " with spaces " },
  ]) {
    await assert.rejects(
      call(db, "reserve", { ...line, ...patch }),
      /inventory_request_invalid/,
    );
  }
  await units(db, 2, 0);
});
test("a foreign workflow receipt with the same order, seller, price and SKU cannot be committed or released", async (t) => {
  const db = await ready(t);
  const prior = await transaction(db, (c) =>
    one(
      c,
      `select (reserve_offer_inventory($1,null,$2,2,2000,'other-workflow',900)).id as id`,
      [line.orderId, line.offerId],
    ),
  );
  for (const step of ["commit", "release"])
    await assert.rejects(
      call(db, step, line, prior.id),
      /inventory_reservation_(key_conflict|not_found)/,
    );
  await assert.rejects(
    call(db, "reserve"),
    /inventory_reservation_key_conflict/,
  );
  await units(db, 2, 2);
});

async function orderLab(t, db, intercept = (_data, apply) => apply()) {
  const h = paymentHarness(t);
  const { store, guest } = h;
  const calls = [];
  store.inventoryReservations = createSupabaseInventoryReservations({
    url: "https://stock.borvat.invalid",
    serviceRoleKey: "sb_secret_test",
    requireBoundLine: true,
    fetchImpl: async (url, init) => {
      assert.equal(
        url,
        "https://stock.borvat.invalid/rest/v1/rpc/order_inventory_v2",
      );
      assert.equal(init.redirect, "error");
      const data = JSON.parse(init.body);
      const {
        p_action: op,
        p_line: body,
        p_reservation_id: id,
        p_ttl_seconds: ttl,
      } = data;
      calls.push([op, body.offerId]);
      const run = async () => {
        try {
          const result = await call(db, op, body, id, ttl);
          return { ok: true, json: async () => result };
        } catch (error) {
          return { ok: false, json: async () => ({ message: error.message }) };
        }
      };
      return intercept(data, run);
    },
  });
  const quote = await store.quote(guest, cart);
  const { id } = store.place(guest, {
    quoteId: quote.id,
    checkout,
    idempotencyKey: "native-stock-lab",
  });
  return {
    ...h,
    id,
    calls,
    worker: () =>
      new store.constructor({
        path: store.db.location(),
        now: store.now,
        receivers: store.receivers,
        inventoryReservations: store.inventoryReservations,
      }),
  };
}
test("a revoked second shop compensates a committed first shop in both the order store and PostgreSQL", async (t) => {
  const db = await ready(t);
  const h = await orderLab(t, db, async (data, run) => {
    if (data.p_action === "commit" && data.p_line.offerId === east.offerId) {
      await units(db, 0, 0);
      await units(db, 2, 2, east.offerId);
      await db.query(
        "update seller_commerce_identities set active=false where commerce_seller_id='seller-b'",
      );
    }
    return run();
  });
  await assert.rejects(
    h.store.reserveOrder(h.guest, h.id),
    /RESERVATION_NOT_CONFIRMED/,
  );
  assert.deepEqual(
    h.store.inventoryRows(h.id).map((r) => r.status),
    ["released", "released"],
  );
  for (const item of [line, east]) await units(db, 2, 0, item.offerId);
  assert.deepEqual(
    h.store.order(h.guest, h.id).portions.map((p) => p.state),
    ["cancelled", "cancelled"],
  );
  await assert.rejects(
    h.store.startPayment(h.guest, h.id, h.provider),
    /ORDER_CANCELLATION_PENDING/,
  );
  assert.equal(h.store.order(h.guest, h.id).payment.status, "not_started");
});
test("a cancellation in another worker must survive a delayed first request and a lost acknowledgement", async (t) => {
  const db = await ready(t);
  const incoming = Promise.withResolvers();
  const gate = Promise.withResolvers();
  let first = true;
  const h = await orderLab(t, db, async (data, run) => {
    if (first && data.p_action === "reserve") {
      first = false;
      incoming.resolve();
      await gate.promise;
      await run();
      throw new Error("reply lost");
    }
    return run();
  });
  const worker = h.worker();
  try {
    const started = h.store.reserveOrder(h.guest, h.id).catch((error) => error);
    await Promise.race([incoming.promise, started]);
    assert.equal(first, false);
    try {
      const cancelled = await worker.cancelUnpaid(h.guest, h.id);
      assert.equal(cancelled.cancellationRequested, true);
      assert.deepEqual(
        cancelled.portions.map((p) => p.state),
        ["cancelled", "cancelled"],
      );
    } finally {
      gate.resolve();
    }
    assert.match((await started).message, /RESERVATION_NOT_CONFIRMED/);
    const cleanup = await worker.expireUnpaid(h.admin);
    assert.deepEqual(cleanup.releaseErrors, []);
    await units(db, 2, 0);
    await units(db, 2, 0, east.offerId);
    await assert.rejects(
      worker.startPayment(h.guest, h.id, h.provider),
      /ORDER_CANCELLATION_PENDING/,
    );
    assert.equal(h.calls.filter(([op]) => op === "commit").length, 0);
  } finally {
    gate.resolve();
    worker.close();
  }
});

test("permanent close and reserve serialize in both directions. The original release still owns compensation", async (t) => {
  const db = await ready(t);
  const closed = await contend(
    db,
    (a) => rpc(a, "close"),
    (b) => rpc(b, "reserve"),
  );
  assert.deepEqual(closed.left, { closed: true, line, receipt: null });
  denied(closed, /inventory_order_closed/);
  const otherRace = await contend(
    db,
    (a) => rpc(a, "reserve", other),
    (b) => rpc(b, "close", other),
  );
  assert.deepEqual(ok(otherRace), {
    closed: true,
    line: other,
    receipt: otherRace.left,
  });
  await assert.rejects(
    call(db, "commit", other, otherRace.left.id),
    /inventory_order_closed/,
  );
  await assert.rejects(
    call(db, "close", { ...other, quantity: 1 }),
    /inventory_reservation_key_conflict/,
  );
  const returned = await call(db, "release", other, otherRace.left.id);
  assert.equal(returned.status, "released");
  assert.deepEqual(await call(db, "close", other), {
    closed: true,
    line: other,
    receipt: returned,
  });
  await assert.rejects(call(db, "reserve", other), /inventory_order_closed/);
  await units(db, 2, 0);
  assert.equal((await call(db, "reserve", east)).status, "active");
  await assert.rejects(
    transaction(
      db,
      (c) => c.query("select * from inventory_private_v2.keys"),
      "authenticated",
    ),
    /permission denied/,
  );
  await assert.rejects(
    transaction(db, (c) => c.query("select * from inventory_private_v2.keys")),
    /permission denied/,
  );
});
test("an interrupted permanent close stays retryable after restart even when both receipts were already released", async (t) => {
  const db = await ready(t);
  let lost = true;
  const h = await orderLab(t, db, async (data, run) => {
    const result = await run();
    if (
      lost &&
      data.p_action === "close" &&
      data.p_line.offerId === line.offerId
    ) {
      lost = false;
      throw new Error("close response lost");
    }
    return result;
  });
  await h.store.reserveOrder(h.guest, h.id);
  await assert.rejects(
    h.store.cancelUnpaid(h.guest, h.id),
    /RESERVATION_NOT_CONFIRMED/,
  );
  assert.equal(lost, false);
  await units(db, 2, 0);
  await units(db, 2, 0, east.offerId);
  const worker = h.worker();
  try {
    const sweep = await worker.expireUnpaid(h.admin);
    assert.deepEqual(sweep.releaseErrors, []);
    assert.deepEqual(
      sweep.results.map((v) => v.order),
      [h.id],
    );
    assert.deepEqual(
      h.calls.filter(([op]) => op === "close").map(([, id]) => id),
      [line.offerId, east.offerId, line.offerId],
    );
    assert.equal(h.calls.filter(([op]) => op === "release").length, 2);
    assert.equal((await worker.expireUnpaid(h.admin)).results.length, 0);
    for (const item of [line, east])
      await assert.rejects(
        call(db, "reserve", { ...item, orderId: h.id }),
        /inventory_order_closed/,
      );
  } finally {
    worker.close();
  }
});

for (const stage of ["reserve", "commit"]) {
  test(
    "a late " +
      stage +
      " receipt from the original worker never re-opens a fully cancelled order",
    async (t) => {
      const db = await ready(t);
      const paused = Promise.withResolvers(),
        resume = Promise.withResolvers();
      let intercepted = false;
      const h = await orderLab(t, db, async (data, run) => {
        const result = await run();
        if (
          !intercepted &&
          data.p_action === stage &&
          data.p_line.offerId === line.offerId
        ) {
          intercepted = true;
          paused.resolve();
          await resume.promise;
        }
        return result;
      });
      const worker = h.worker();
      try {
        const current = h.store
          .reserveOrder(h.guest, h.id)
          .catch((error) => error);
        await Promise.race([current, paused.promise]);
        assert.equal(intercepted, true);
        try {
          const cancelled = await worker.cancelUnpaid(h.guest, h.id);
          assert.equal(cancelled.cancellationRequested, true);
          await units(db, 2, 0);
          await units(db, 2, 0, east.offerId);
        } finally {
          resume.resolve();
        }
        const result = await current;
        if (result instanceof Error)
          assert.match(result.message, /RESERVATION_NOT_CONFIRMED/);
        else assert.equal(result.cancellationRequested, true);
        assert.deepEqual(
          worker.inventoryRows(h.id).map((r) => r.status),
          Array(stage === "reserve" ? 1 : 2).fill("released"),
        );
        assert.deepEqual((await worker.expireUnpaid(h.admin)).results, []);
        assert.equal(
          h.calls.filter(([op]) => op === "release").length,
          stage === "reserve" ? 1 : 2,
        );
        await units(db, 2, 0);
        await units(db, 2, 0, east.offerId);
        assert.equal(
          h.store.order(h.guest, h.id).payment.status,
          "not_started",
        );
      } finally {
        resume.resolve();
        worker.close();
      }
    },
  );
}
test("a new hold created after a lock wait starts its full lifetime at the stock decision, without extending on replay", async (t) => {
  const db = await ready(t);
  let barrier;
  const race = await contend(
    db,
    lockOffer,
    (b) => rpc(b, "reserve", line, null, 60),
    async (a) => {
      barrier = (await one(a, "select clock_timestamp()::text as barrier"))
        .barrier;
    },
  );
  const held = ok(race);
  const fields = await one(
    db,
    `select created_at>$1::timestamptz as fresh,
    extract(epoch from expires_at-created_at)::int as seconds from offer_inventory_reservations where id=$2`,
    [barrier, held.id],
  );
  assert.deepEqual(fields, { fresh: true, seconds: 60 });
  assert.deepEqual(await call(db, "reserve"), held);
});
test("a cancelled key is independent of later offers and unambiguous when IDs contain colons", async (t) => {
  const db = await ready(t);
  const a = { ...line, orderId: "one:two", offerId: "three" };
  const b = { ...line, orderId: "one", offerId: "two:three" };
  assert.deepEqual(await call(db, "close", a), {
    closed: true,
    line: a,
    receipt: null,
  });
  await edit(db, { offer_id: a.offerId });
  await edit(db, { offer_id: b.offerId });
  await assert.rejects(call(db, "reserve", a), /inventory_order_closed/);
  assert.equal((await call(db, "reserve", b)).status, "active");
  await units(db, 2, 0, a.offerId);
  await units(db, 2, 2, b.offerId);
});
