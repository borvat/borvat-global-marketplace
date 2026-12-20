import assert from "node:assert/strict";
import test from "node:test";
import { managedPath, photoKind, photoReference } from "../src/lib/catalog/seller-photos";
import {
  readListingForm,
  listingForm,
  saveListing,
  removeListing,
  listingPage,
} from "../src/lib/catalog/seller-listings";

const owner = "01914377-c8a2-42de-9aef-2a39bce9ad1b",
  id = "ced14538-f5d1-4480-a9ab-f9ff0dddc5c6";
const p = {
  id,
  seller_id: owner,
  title: "Glas",
  description: "Een drinkglas",
  price_cents: 1295,
  category_id: null,
  stock: 0,
  is_active: false,
  is_draft: true,
  image_url: null,
  updated_at: "2026-10-11T08:30:00.123456Z",
};
test("a new listing never assumes stock or permission to publish, cents and quantities are strict", () => {
  const empty = listingForm(null);
  assert.equal(empty.live, false);
  assert.equal(empty.stock, "0");
  assert.throws(() => readListingForm(empty));
  const f = listingForm(p),
    v = readListingForm(f);
  assert.equal(v.price_cents, 1295);
  assert.equal(v.title, p.title);
  assert.equal(v.stock, 0);
  assert.equal(v.is_active, false);
  assert.equal(v.is_draft, true);
  assert.equal(readListingForm({ ...f, price: "0.01" }).price_cents, 1);
  for (const val of ["", "012", "0.001", "1e4", "-1", "1,222", "14.50 EUR", "0", "1000000,00"])
    assert.throws(() => readListingForm({ ...f, price: val }));
  for (const val of ["+2", "3.9", "2e3", "1,5", "1000000", ""])
    assert.throws(() => readListingForm({ ...f, stock: val }));
  for (const val of ["Glas\nkort", "@shop", "✉ mail [at] example dot nl", "a", " ".repeat(20)])
    assert.throws(() => readListingForm({ ...f, title: val }));
});
test("photo references stay bound to the exact owner's folder and an accepted image type", async () => {
  const ref = photoReference(owner, id, "image/webp");
  assert.equal(managedPath(ref, owner), owner + "/" + id + ".webp");
  assert.equal(managedPath(ref, id), null);
  for (const raw of [
    null,
    ref + "?a",
    ref + "#s",
    ref + "/../" + id,
    ref.replace(".webp", ".svg"),
    "https://other.invalid/" + ref,
    ref + "..jpg",
  ])
    assert.equal(managedPath(raw, owner), null);
  assert.throws(() => photoReference(owner, id, "image/svg+xml"));
  assert.throws(() => photoReference("../" + owner, id, "image/jpeg"));
  assert.equal(await photoKind(new Blob(["<svg></svg>"], { type: "image/jpeg" })), null);
  assert.equal(
    await photoKind(new Blob([new Uint8Array(8 * 1024 * 1024 + 1)], { type: "image/png" })),
    null,
  );
  assert.equal(
    await photoKind(
      new Blob([Uint8Array.of(255, 216, 255, 1, 2, 3, 4, 0, 9, 10, 11, 12)], {
        type: "image/jpeg",
      }),
    ),
    "image/jpeg",
  );
});
function driver(opts = {}) {
  const logs = [],
    preds = [];
  let ownerReads = 0,
    row = opts.row ?? p,
    method = "read",
    payload = null;
  const rows = opts.rows ?? [row];
  const query = {
    select(cols) {
      logs.push(["fields", cols]);
      return query;
    },
    order() {
      return query;
    },
    range(a, b) {
      return { data: rows.slice(a, b + 1), count: rows.length, error: null };
    },
    eq(k, v) {
      preds.push([k, v]);
      return query;
    },
    delete() {
      method = "delete";
      return query;
    },
    insert(v) {
      method = "insert";
      payload = v;
      return query;
    },
    update(v) {
      method = "update";
      payload = v;
      return query;
    },
    async maybeSingle() {
      logs.push([method, preds.slice(), payload]);
      if (method !== "read" && opts.fail) return { data: null, error: { message: "Private text" } };
      if (preds.some(([k, v]) => row[k] !== v) && method !== "insert")
        return { data: null, error: null };
      if (method === "delete") return { data: opts.missing ? null : row, error: null };
      if (method === "read") return { data: row, error: null };
      row = { ...row, ...payload, ...opts.returned };
      return { data: row, error: null };
    },
  };
  return {
    logs,
    db: {
      auth: {
        getUser: async () => ({
          data: { user: { id: ownerReads++ === 0 ? owner : (opts.owner ?? owner) } },
          error: null,
        }),
      },
      rpc: async (name, args) => {
        assert.equal(name, "seller_is_approved_for_publication");
        assert.equal(args.p_seller_id, owner);
        return { data: opts.eligible === true, error: null };
      },
      from(name) {
        assert.equal(name, "products");
        preds.length = 0;
        method = "read";
        payload = null;
        return query;
      },
    } as never,
  };
}
const edit = readListingForm({ ...listingForm(p), price: "21,02" });
test("an edit matches owner, id, stock, price and precise version without rebinding", async () => {
  const m = driver();
  const saved = await saveListing(m.db, owner, id, p, edit);
  assert.equal(saved.price_cents, 2102);
  assert.notEqual(saved.updated_at, p.updated_at);
  const [, where, change] = m.logs.find(([event]) => event === "update");
  for (const k of ["seller_id", "id", "price_cents", "stock", "updated_at"])
    assert.ok(
      where.some(([key, val]) => key === k && val === p[k]),
      k,
    );
  assert.equal(change.seller_id, undefined);
  assert.equal(change.original_price_cents, undefined);
});
test("stale versions, price or stock changes, unacknowledged edits and switched identities are rejected", async () => {
  for (const options of [
    { row: { ...p, updated_at: "2026-10-11T08:30:00.123457Z" } },
    { row: { ...p, price_cents: 2 } },
    { row: { ...p, stock: 1 } },
    { row: { ...p, title: "Another" } },
    { owner: id },
    { fail: true },
    { returned: { price_cents: 5 } },
    { returned: { seller_id: id } },
  ]) {
    const m = driver(options);
    await assert.rejects(saveListing(m.db, owner, id, p, edit));
    if (options.owner) assert.ok(!m.logs.find(([event]) => event === "update"));
  }
  await assert.rejects(saveListing(driver().db, owner, id, { ...p, seller_id: id }, edit));
});
test("server-side eligibility is rechecked and a saved draft remains a draft", async () => {
  const active = { ...edit, is_active: true, is_draft: false };
  for (const options of [{ eligible: false }, { eligible: 1 }, {}]) {
    const m = driver(options);
    await assert.rejects(saveListing(m.db, owner, id, p, active));
    assert.ok(!m.logs.find(([event]) => event === "update"));
  }
  const m = driver({ eligible: true, returned: { is_active: false, is_draft: true } });
  const held = await saveListing(m.db, owner, id, p, active);
  assert.equal(held.is_active, false);
  assert.equal(held.is_draft, true);
});
test("delete only a confirmed owned draft at its exact revision, preserve live products", async () => {
  for (const options of [
    { missing: true },
    { fail: true },
    { owner: id },
    { row: { ...p, stock: 22 } },
    { row: { ...p, is_active: true } },
  ]) {
    await assert.rejects(removeListing(driver(options).db, owner, p));
  }
  await assert.rejects(removeListing(driver().db, owner, { ...p, seller_id: id }));
  await assert.rejects(
    removeListing(driver().db, owner, { ...p, is_active: true, is_draft: false }),
  );
  await removeListing(driver().db, owner, p);
});
test("catalogue reads distinguish paging, incomplete responses and ownership mismatches", async () => {
  const list = Array.from({ length: 26 }, (_, n) => ({ ...p, id: "local-" + n }));
  const m = driver({ rows: list });
  assert.equal((await listingPage(m.db, owner, 0)).rows.length, 24);
  assert.equal((await listingPage(m.db, owner, 1)).rows.length, 2);
  for (const rows of [
    [p, { ...p, seller_id: id }],
    [p, p],
    [p, { ...p, id: "other", stock: -1 }],
  ]) {
    await assert.rejects(listingPage(driver({ rows }).db, owner, 0));
  }
});
