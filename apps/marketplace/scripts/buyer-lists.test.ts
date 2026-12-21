import { accountOrders, accountName } from "../src/lib/buyer-account";
import { cartUnits, savedPage, savedAmong } from "../src/lib/catalog/buyer-lists";
import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import { readCart } from "../src/lib/catalog/basket-actions";

const owner = "buyer-a";
function sample(n = 3) {
  return Array.from({ length: n }, (_, i) => ({
    id: "row-" + i,
    product_id: "p-" + i,
    user_id: owner,
    quantity: (i % 2) + 1,
    products: {
      id: "p-" + i,
      seller_id: "seller-" + (i % 2),
      price_cents: 1295,
      stock: 10,
      title: "Vaas " + i,
      image_url: null,
      is_active: true,
      is_draft: false,
      contact: "not included",
    },
    personal: "not included",
  }));
}
function fixture(n = 3, mode = "", cap = 250) {
  const rows = sample(n);
  const log: URL[] = [];
  const db = createClient<Database>("http://127.0.0.1:4148", "synthetic", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const address = new URL(String(url)),
          p = address.searchParams;
        assert.equal(address.origin, "http://127.0.0.1:4148");
        assert.equal(init?.method, "GET");
        log.push(address);
        const fields = p.get("select") ?? "";
        const start = Number(p.get("offset") ?? 0);
        const limit = Number(p.get("limit") ?? n);
        if (mode === "outage" && start > 0)
          return Response.json({ message: "private data" }, { status: 400 });
        const data = structuredClone(rows.slice(start, start + Math.min(limit, cap)));
        if (mode === "buyer" && data.length) data[0].user_id = "buyer-b";
        if (mode === "repeated" && start && data.length) data[0] = rows[0];
        if (mode === "duplicate" && data.length > 1)
          data[1].product_id = data[1].products.id = data[0].product_id;
        if (mode === "mismatch" && data.length) data[0].products.id = "another";
        if (mode === "contact" && data.length) data[0].products.title = "test@example.invalid";
        if (mode === "missing" && start > 0) data.length = 0;
        if (mode === "inactive" && data.length) data[0].products.is_draft = true;
        if (mode === "invalid" && data.length) data[0].quantity = -1;
        if (mode === "unpriced" && data.length)
          delete (data[0].products as { price_cents?: number }).price_cents;
        if (mode === "zero" && data.length) data[0].products.price_cents = 0;
        const count = mode === "drift" && start > 0 ? n + 1 : mode === "over" ? 1_000_000_000 : n;
        const result = data.map((row) =>
          fields.includes("products(") ? row : { ...row, products: undefined },
        );
        return Response.json(result, {
          headers:
            mode === "unknown"
              ? {}
              : {
                  "Content-Range":
                    (result.length ? start + "-" + (start + result.length - 1) : "*") + "/" + count,
                },
        });
      },
    },
  });
  return { db, log };
}
test("a service row cap never drops the rest of the buyer's basket or its amount", async () => {
  const { db, log } = fixture(1031, "", 73);
  const { rows, summary } = await readCart(db, owner);
  assert.equal(rows.length, 1031);
  assert.deepEqual(summary, { count: 1546, subtotal: 1546 * 1295, unavailable: 0 });
  assert.equal(rows.at(-1)?.products?.id, "p-1030");
  assert.doesNotMatch(JSON.stringify(rows), /user_id|not included|personal|contact/);
  assert.equal(log.length, 15);
  assert.ok(
    log.every(
      (x) =>
        x.searchParams.get("user_id") === "eq." + owner &&
        x.searchParams.get("order") === "created_at.asc,id.asc" &&
        !/email|\*|address/.test(x.searchParams.get("select")!),
    ),
  );
  assert.equal(log[1].searchParams.get("offset"), "73");
});
test("zero and unpriced, hidden or contact-bearing lines are distinct", async () => {
  assert.deepEqual((await readCart(fixture(0).db, owner)).summary, {
    count: 0,
    subtotal: 0,
    unavailable: 0,
  });
  const free = await readCart(fixture(2, "zero").db, owner);
  assert.equal(free.rows[0].products?.price_cents, 0);
  assert.deepEqual(free.summary, { count: 3, subtotal: 2590, unavailable: 0 });
  for (const mode of ["inactive", "contact", "unpriced"]) {
    const { rows, summary } = await readCart(fixture(2, mode).db, owner);
    assert.equal(rows[0].products, null, mode);
    assert.deepEqual(summary, { count: 3, subtotal: 2590, unavailable: 1 });
    assert.doesNotMatch(JSON.stringify(rows), /example\.invalid/);
  }
});
for (const mode of [
  "buyer",
  "unknown",
  "drift",
  "repeated",
  "duplicate",
  "invalid",
  "mismatch",
  "missing",
  "outage",
  "over",
])
  test("basket total is withheld on " + mode, async () => {
    const { db } = fixture(170, mode, 81);
    await assert.rejects(readCart(db, owner), (e) => !String(e).includes("private"));
  });
test("an absent buyer never starts a basket query", async () => {
  const { db, log } = fixture();
  await assert.rejects(readCart(db, " "));
  assert.equal(log.length, 0);
});

test("basket icon uses complete counts and does not request any product details", async () => {
  const { db, log } = fixture(1031, "", 73);
  assert.equal(await cartUnits(db, owner), 1546);
  assert.ok(log.every((x) => x.searchParams.get("select") === "id,quantity,user_id,product_id"));
  assert.equal(log.length, 15);
  for (const mode of [
    "buyer",
    "unknown",
    "drift",
    "repeated",
    "duplicate",
    "invalid",
    "missing",
    "outage",
    "over",
  ]) {
    await assert.rejects(cartUnits(fixture(170, mode, 81).db, owner), mode);
  }
});
test("wishlist pages bind the owner, product, order and exact slice. Unavailable titles are never copied", async () => {
  const page = await savedPage(fixture(55).db, owner, 1);
  assert.equal(page.total, 55);
  assert.equal(page.items.length, 24);
  assert.equal(page.items[0].id, "p-24");
  assert.deepEqual(page.unavailable, []);
  assert.doesNotMatch(JSON.stringify(page), /personal|contact|user_id|not included/);
  assert.equal((await savedPage(fixture(55).db, owner, 2)).items.length, 7);
  assert.deepEqual((await savedPage(fixture(0).db, owner, 0)).items, []);
  for (const mode of ["inactive", "contact", "unpriced"]) {
    const x = await savedPage(fixture(3, mode).db, owner, 0);
    assert.equal(x.items.length, 2);
    assert.deepEqual(x.unavailable, ["p-0"]);
    assert.doesNotMatch(JSON.stringify(x), /example\.invalid/);
  }
  for (const mode of ["buyer", "unknown", "duplicate", "mismatch"])
    await assert.rejects(savedPage(fixture(3, mode).db, owner, 0), mode);
  await assert.rejects(savedPage(fixture(55, "", 13).db, owner, 1));
  await assert.rejects(savedPage(fixture(3).db, owner, -1));
});
test("wishlist selection can only confirm the requested group with a complete reply", async () => {
  const { db, log } = fixture(2);
  const selected = ["p-0", "p-1", "p-2"];
  assert.deepEqual([...(await savedAmong(db, owner, selected))], ["p-0", "p-1"]);
  assert.equal(log[0].searchParams.get("user_id"), "eq." + owner);
  assert.equal(log[0].searchParams.get("product_id"), "in.(p-0,p-1,p-2)");
  for (const mode of ["buyer", "unknown", "duplicate"])
    await assert.rejects(savedAmong(fixture(3, mode).db, owner, selected), mode);
  await assert.rejects(savedAmong(fixture(3, "", 1).db, owner, selected));
  await assert.rejects(savedAmong(fixture(3).db, owner, ["p-2"]));
  await assert.rejects(savedAmong(fixture(3).db, owner, ["p-0", "p-0"]));
  await assert.rejects(
    savedAmong(
      fixture(3).db,
      owner,
      Array.from({ length: 41 }, (_, i) => "p-" + i),
    ),
  );
});
function recentFixture(mode = "") {
  const log: URL[] = [];
  const db = createClient<Database>("http://127.0.0.1:4148", "synthetic", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const address = new URL(String(url)),
          p = address.searchParams;
        assert.equal(address.origin, "http://127.0.0.1:4148");
        log.push(address);
        assert.equal(init?.method, "GET");
        if (address.pathname.endsWith("/profiles")) {
          assert.equal(p.get("select"), "full_name,id");
          assert.equal(p.get("id"), "eq." + owner);
          return Response.json(
            mode === "missing"
              ? []
              : [
                  {
                    full_name: " Lina ",
                    id: mode === "buyer" ? "buyer-b" : owner,
                    hidden: "not included",
                  },
                ],
          );
        }
        assert.equal(p.get("user_id"), "eq." + owner);
        const length = mode === "short" ? 2 : mode === "long" ? 4 : 3;
        const data = Array.from({ length }, (_, i) => ({
          id: "9111111" + (mode === "repeated" ? 0 : i) + "-1111-4111-8111-111111111111",
          user_id: mode === "buyer" ? "buyer-b" : owner,
          total_cents: mode === "invalid" ? -50 : 1295,
          created_at: mode === "stamp" ? "2026-02-31T12:00:00Z" : "2026-06-01T10:00:00Z",
          status: i ? "processing" : "private state",
          shipping_address: "not included",
        }));
        return Response.json(data, {
          headers: mode === "unknown" ? {} : { "Content-Range": "0-" + (data.length - 1) + "/14" },
        });
      },
    },
  });
  return { db, log };
}
test("owner profile name and three recent orders validate the source before rendering", async () => {
  const { db, log } = recentFixture();
  assert.equal(await accountName(db, owner), "Lina");
  assert.equal(await accountName(recentFixture("missing").db, owner), null);
  await assert.rejects(accountName(recentFixture("buyer").db, owner));
  const rows = await accountOrders(db, owner);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].status, "unknown");
  assert.doesNotMatch(JSON.stringify(rows), /user_id|private|address|not included/);
  assert.equal(log[1].searchParams.get("limit"), "3");
  assert.equal(log[1].searchParams.get("order"), "created_at.desc,id.asc");
  for (const mode of ["buyer", "short", "long", "unknown", "invalid", "stamp", "repeated"])
    await assert.rejects(accountOrders(recentFixture(mode).db, owner), mode);
});
