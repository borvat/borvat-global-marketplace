/** Synthetic two-company checkouts. No service credentials or remote calls. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { paymentHarness, cart, checkout } from "./_payments-support.mjs";

const rejectB = async (e) => ({
  commandId: e.command_id,
  company: "TEST-B",
  status: "rejected",
  references: [],
  native: { rejected: true },
});

async function setup(t) {
  const h = paymentHarness(t);
  const { store, guest } = h;
  const calls = [];
  const records = new Map();
  const inventory = {
    async reserve(input) {
      const {
        orderId,
        offerId,
        quantity,
        expectedPriceCents: priceCents,
      } = input;
      calls.push(["reserve", offerId]);
      const row = {
        id: "hold-" + orderId + "-" + offerId,
        orderId,
        offerId,
        quantity,
        priceCents,
        status: "active",
        expiresAt: new Date(store.now() + 900000).toISOString(),
      };
      records.set(row.id, row);
      return { ...row };
    },
    async commit(id) {
      calls.push(["commit", id]);
      const row = records.get(id);
      if (row.status === "active") row.status = "committed";
      return { ...row };
    },
    async release(id) {
      calls.push(["release", id]);
      const row = records.get(id);
      if (row.status !== "expired") row.status = "released";
      return { ...row };
    },
  };
  store.inventoryReservations = inventory;
  const quote = await store.quote(guest, cart);
  const { id } = store.place(guest, {
    quoteId: quote.id,
    checkout,
    idempotencyKey: "two-shops",
  });
  const reserve = () => store.reserveOrder(guest, id);
  const cancel = () => store.cancelUnpaid(guest, id);
  const states = () => store.inventoryRows(id).map((r) => r.status);
  const simulate = (status) =>
    store.simulatePayment(h.admin, id, {
      status,
      reference: "SIM",
      eventId: "evt-" + status,
    });
  return {
    ...h,
    id,
    calls,
    inventory,
    records,
    reserve,
    cancel,
    states,
    simulate,
  };
}

test("a mixed native rejection frees both inventory holds immediately and a retry takes none", async (t) => {
  const h = await setup(t);
  h.store.receivers["TEST-B"].execute = rejectB;
  const order = await h.reserve();
  assert.deepEqual(order.portions.map((p) => p.state).sort(), [
    "cancelled",
    "reservation_rejected",
  ]);
  assert.deepEqual(h.states(), ["released", "released"]);
  const calls = h.calls.slice();
  await h.reserve();
  assert.deepEqual(h.calls, calls);
  assert.throws(
    () => h.simulate("pending"),
    /RESERVATION_NOT_CONFIRMED|ORDER_CANCELLATION_PENDING/,
  );
});

test("provider and simulator stay closed in the gap between native and last inventory commitment", async (t) => {
  const h = await setup(t);
  const { promise: paused, resolve: pause } = Promise.withResolvers();
  const { promise: resumed, resolve: resume } = Promise.withResolvers();
  const commit = h.inventory.commit;
  h.inventory.commit = async (id) => {
    if (id.endsWith("alternative")) {
      pause();
      await resumed;
    }
    return commit(id);
  };
  let attempted = 0;
  const provider = {
    name: h.provider.name,
    createIntent: async () => {
      attempted++;
      return { reference: "UNSAFE" };
    },
  };
  const confirmation = h.reserve();
  await paused;
  try {
    assert.deepEqual(h.states(), ["committed", "active"]);
    await assert.rejects(
      h.store.startPayment(h.guest, h.id, provider),
      /RESERVATION_NOT_CONFIRMED/,
    );
    assert.equal(attempted, 0);
    for (const status of ["pending", "succeeded"])
      assert.throws(() => h.simulate(status), /RESERVATION_NOT_CONFIRMED/);
  } finally {
    resume();
    await confirmation;
  }
  assert.deepEqual(h.states(), ["committed", "committed"]);
  const order = await h.store.startPayment(h.guest, h.id, h.provider);
  assert.equal(order.payment.status, "pending");
});

test("a transient release fault leaves that line retryable without stranding a different shop", async (t) => {
  const h = await setup(t);
  await h.reserve();
  const release = h.inventory.release;
  h.inventory.release = async (id) => {
    if (id.endsWith("-1")) throw new Error("upstream-private-detail");
    return release(id);
  };
  await assert.rejects(h.cancel(), /RESERVATION_NOT_CONFIRMED/);
  assert.deepEqual(h.states(), ["committed", "released"]);
  h.inventory.release = release;
  await h.cancel();
  await h.cancel();
  assert.deepEqual(h.states(), ["released", "released"]);
  assert.equal(h.calls.filter(([op]) => op === "release").length, 2);
});

test("a foreign hold reply cannot redirect a release, a payment or a native command", async (t) => {
  const h = await setup(t);
  const reserve = h.inventory.reserve;
  h.inventory.reserve = async (input) => ({
    ...(await reserve(input)),
    orderId: "some-other-order",
  });
  await assert.rejects(h.reserve(), /RESERVATION_NOT_CONFIRMED/);
  assert.deepEqual(h.states(), []);
  assert.equal(h.calls.length, 1);
  assert.equal(h.count("SELECT count(*) FROM channel_commands"), 0);
});

test("a commit for another reservation is refused and cleanup uses the original IDs", async (t) => {
  const h = await setup(t);
  const commit = h.inventory.commit;
  h.inventory.commit = async (id) => ({ ...(await commit(id)), id: "foreign" });
  await assert.rejects(h.reserve(), /RESERVATION_NOT_CONFIRMED/);
  assert.deepEqual(h.states(), ["released", "released"]);
  assert.ok(h.calls.every(([, id]) => id !== "foreign"));
  assert.ok(
    h.store.order(h.guest, h.id).portions.every((p) => p.state === "cancelled"),
  );
});

test("an invalid release receipt cannot silently strand stock", async (t) => {
  const h = await setup(t);
  await h.reserve();
  const release = h.inventory.release;
  h.inventory.release = async (id) => ({
    ...(await release(id)),
    priceCents: 0,
  });
  await assert.rejects(h.cancel(), /RESERVATION_NOT_CONFIRMED/);
  assert.deepEqual(h.states(), ["committed", "committed"]);
  h.inventory.release = release;
  await h.cancel();
  assert.deepEqual(h.states(), ["released", "released"]);
});

test("an expired unpaid order cannot acquire new stock or generate reserve commands", async (t) => {
  const h = await setup(t);
  h.tick(900001);
  const order = await h.reserve();
  assert.ok(order.portions.every((p) => p.state === "cancelled"));
  assert.deepEqual(h.calls, []);
  assert.equal(h.count("SELECT count(*) FROM channel_commands"), 0);
});

test("a cancellation arriving while a hold is in flight stops the next shop", async (t) => {
  const h = await setup(t);
  const { promise: paused, resolve: pause } = Promise.withResolvers();
  const { promise: resumed, resolve: resume } = Promise.withResolvers();
  const reserve = h.inventory.reserve;
  h.inventory.reserve = async (input) => {
    pause();
    await resumed;
    return reserve(input);
  };
  const first = h.reserve();
  await paused;
  const cancel = h.cancel();
  resume();
  const [a, b] = await Promise.all([first, cancel]);
  assert.ok(a.cancellationRequested && b.cancellationRequested);
  assert.deepEqual(
    h.calls.map(([op]) => op),
    ["reserve", "release"],
  );
  assert.equal(h.count("SELECT count(*) FROM channel_commands"), 0);
  assert.deepEqual(h.states(), ["released"]);
});

test("overlapping retries for one order share inventory writes", async (t) => {
  const h = await setup(t);
  await Promise.all([h.reserve(), h.reserve(), h.reserve()]);
  assert.deepEqual(h.states(), ["committed", "committed"]);
  assert.deepEqual(
    h.calls.map(([op]) => op),
    ["reserve", "reserve", "commit", "commit"],
  );
  assert.equal(
    h.count("SELECT count(*) FROM channel_commands WHERE operation='reserve'"),
    2,
  );
});

test("committed evidence must still cover every frozen line to open payment", async (t) => {
  const h = await setup(t);
  await h.reserve();
  h.store.db
    .prepare(
      "UPDATE inventory_order_reservations SET quantity=99 WHERE order_id=?",
    )
    .run(h.id);
  await assert.rejects(
    h.store.startPayment(h.guest, h.id, h.provider),
    /RESERVATION_NOT_CONFIRMED/,
  );
  assert.throws(() => h.simulate("succeeded"), /RESERVATION_NOT_CONFIRMED/);
});

test("seller cancellation closes payment before native I/O and cannot expose the other shop", async (t) => {
  const h = await setup(t);
  await h.reserve();
  const gate = Promise.withResolvers(),
    io = Promise.withResolvers();
  const receiver = h.store.receivers["TEST-A"];
  const execute = receiver.execute;
  receiver.execute = async (e) => {
    gate.resolve();
    await io.promise;
    return execute(e);
  };
  const action = h.store.executePortion(h.seller, h.id, "seller-a", "cancel");
  await gate.promise;
  let result;
  try {
    await assert.rejects(
      h.store.startPayment(h.guest, h.id, h.provider),
      /ORDER_CANCELLATION_PENDING/,
    );
  } finally {
    io.resolve();
    result = await action;
  }
  assert.equal(result.order.portions.length, 1);
  assert.equal(result.order.portions[0].sellerId, "seller-a");
  assert.deepEqual(h.states(), ["released", "released"]);
  assert.ok(
    h.store.order(h.guest, h.id).portions.every((p) => p.state === "cancelled"),
  );
});

test("expiry cleanup continues to the next unpaid order and retries only the missing release", async (t) => {
  const h = await setup(t);
  await h.reserve();
  const quote = await h.store.quote(h.guest, cart);
  const next = h.store.place(h.guest, {
    quoteId: quote.id,
    checkout,
    idempotencyKey: "next-sweep",
  });
  await h.store.reserveOrder(h.guest, next.id);
  const release = h.inventory.release;
  h.inventory.release = async (id) => {
    if (id === "hold-" + h.id + "-demo-offer-1")
      throw new Error("transport fault");
    return release(id);
  };
  h.tick(900001);
  const first = await h.store.expireUnpaid(h.admin);
  assert.deepEqual(first.releaseErrors, [
    { order: h.id, code: "RESERVATION_NOT_CONFIRMED" },
  ]);
  assert.deepEqual(
    first.results.map((r) => r.order),
    [next.id],
  );
  assert.ok(
    h.store.inventoryRows(next.id).every((r) => r.status === "released"),
  );
  h.inventory.release = release;
  const second = await h.store.expireUnpaid(h.admin);
  assert.deepEqual(
    second.results.map((r) => r.order),
    [h.id],
  );
  assert.deepEqual(h.states(), ["released", "released"]);
  assert.equal((await h.store.expireUnpaid(h.admin)).results.length, 0);
});

test("a missing adapter cannot downgrade payment checks on an inventory-backed order", async (t) => {
  const h = await setup(t);
  await h.reserve();
  h.store.inventoryReservations = null;
  await assert.rejects(
    h.store.startPayment(h.guest, h.id, h.provider),
    /RESERVATION_NOT_CONFIRMED/,
  );
  assert.throws(() => h.simulate("pending"), /RESERVATION_NOT_CONFIRMED/);
  await assert.rejects(h.cancel(), /RESERVATION_NOT_CONFIRMED/);
  h.store.inventoryReservations = h.inventory;
  await h.cancel();
  assert.deepEqual(h.states(), ["released", "released"]);
});

test("a failed final commit after the first shop's deduction compensates both and forbids payment", async (t) => {
  const h = await setup(t);
  const commit = h.inventory.commit;
  h.inventory.commit = async (id) => {
    const row = await commit(id);
    if (id.endsWith("alternative")) throw new Error("reply lost");
    return row;
  };
  await assert.rejects(h.reserve(), /RESERVATION_NOT_CONFIRMED/);
  assert.deepEqual(h.states(), ["released", "released"]);
  assert.ok([...h.records.values()].every((r) => r.status === "released"));
  await assert.rejects(
    h.store.startPayment(h.guest, h.id, h.provider),
    /ORDER_CANCELLATION_PENDING/,
  );
});

test("seller-side reserve shares the same commit and cancellation rules", async (t) => {
  const h = await setup(t);
  await h.store.executePortion(h.seller, h.id, "seller-a", "reserve");
  assert.deepEqual(h.states(), ["active", "active"]);
  h.store.receivers["TEST-B"].execute = rejectB;
  const second = await h.store.executePortion(
    h.admin,
    h.id,
    "seller-b",
    "reserve",
  );
  assert.equal(second.command.state, "rejected");
  assert.deepEqual(h.states(), ["released", "released"]);
  assert.ok(second.order.cancellationRequested);
  assert.throws(
    () => h.simulate("succeeded"),
    /RESERVATION_NOT_CONFIRMED|ORDER_CANCELLATION_PENDING/,
  );
});

test("a fresh worker recovers a lost release receipt without re-reserving a single item", async (t) => {
  const h = await setup(t);
  await h.reserve();
  const release = h.inventory.release;
  h.inventory.release = async (id) => {
    const receipt = await release(id);
    if (id.endsWith("-1")) throw new Error("lost acknowledgement");
    return receipt;
  };
  await assert.rejects(h.cancel(), /RESERVATION_NOT_CONFIRMED/);
  const reopened = new h.store.constructor({
    path: h.store.db.location(),
    now: h.store.now,
    receivers: h.store.receivers,
    inventoryReservations: { ...h.inventory, release },
  });
  try {
    assert.deepEqual(
      reopened.inventoryRows(h.id).map((r) => r.status),
      ["committed", "released"],
    );
    const sweep = await reopened.expireUnpaid(h.admin);
    assert.deepEqual(sweep.releaseErrors, []);
    assert.deepEqual(
      sweep.results.map((r) => r.order),
      [h.id],
    );
    assert.deepEqual(h.states(), ["released", "released"]);
    assert.equal(h.calls.filter(([op]) => op === "release").length, 3);
    assert.equal(h.calls.filter(([op]) => op === "reserve").length, 2);
  } finally {
    reopened.close();
  }
});
