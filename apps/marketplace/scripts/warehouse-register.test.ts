import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import {
  keyFor,
  sampleTime,
  person,
  alt,
  org,
  shop,
  second,
  other,
  foreign,
  storeSample,
  records,
  readFunction,
} from "../../../scripts/commerce-integration/route-fixture/register.mjs";
import { workspaces, readStore } from "../src/lib/catalog/workspace-access";
import { warehouse, matchRegister, registerRows } from "../src/lib/catalog/warehouse-register";

const scope = { actor: person, company: org, store: shop };
function fixture(count = 4) {
  const s = storeSample(count);
  const host = "http://127.0.0.1:4148";
  const db = createClient<Database>(host, "test", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const address = new URL(String(url)),
          p = address.searchParams;
        assert.equal(address.origin, host);
        const name = address.pathname.split("/").pop()!;
        const rpc = address.pathname.includes("/rpc/");
        if (!rpc) assert.equal(init?.method, "GET");
        const args = init?.body ? JSON.parse(String(init.body)) : Object.fromEntries(p);
        s.log.push({ name, fields: p.get("select"), args, method: init?.method });
        if (s.fail === name)
          return Response.json({ message: "private diagnostics" }, { status: 403 });
        if (rpc && name !== "seller_list_workspaces")
          return Response.json(readFunction(s, name, args));
        const response = records(s, name, p);
        if (s.corrupt) s.corrupt(name, response);
        const { count, data, start } = response;
        return Response.json(data, {
          headers:
            s.missing === name
              ? {}
              : {
                  "content-range": data.length
                    ? `${start}-${start + data.length - 1}/${count}`
                    : "*/" + count,
                },
        });
      },
    },
  });
  db.auth.getUser = async () => ({ data: { user: { id: s.user } }, error: null }) as never;
  return { s, db };
}
test("workspaces have one actor, exact totals and consistent company / store bindings", async () => {
  const { s, db } = fixture();
  s.cap = 1;
  const visible = await workspaces(db, person);
  assert.equal(visible.length, 3);
  assert.deepEqual(
    visible.map((r) => r.store_id),
    [shop, second, foreign],
  );
  const row = await readStore(db, scope);
  assert.equal(row?.display_name, "Linde West");
  assert.ok(!JSON.stringify(row).includes("private@"));
  await assert.rejects(readStore(db, { ...scope, store: foreign }));
  await assert.rejects(readStore(db, { ...scope, company: other }));
  s.tables.seller_list_workspaces[2].store_id = shop;
  await assert.rejects(workspaces(db, person));
  s.user = alt;
  await assert.rejects(readStore(db, scope));
});
test("company reservations are deducted once after release and consumption, never once per bin", async () => {
  const { s, db } = fixture();
  s.cap = 2;
  const report = await warehouse(db, scope);
  const item = report.items.find((c) => c.code === "SKU-00000")!;
  assert.equal(item.sku, keyFor(100000));
  assert.equal(item.stock?.bins.length, 2);
  assert.equal(item.stock?.bins[0].warehouse, "WH-A");
  assert.equal(item.stock?.bins[0].location, "Pad A03");
  assert.equal(item.stock?.bins[1].other, 3);
  assert.deepEqual(report.totals, {
    recorded: 18,
    sellable: 15,
    other: 3,
    reserved: 8,
    free: 7,
    shortage: 0,
    unrecorded: 2,
  });
  assert.equal(item.stock?.free, 7);
  assert.equal(report.items.find((c) => c.code === "SKU-00001")?.stock?.free, 0);
  assert.equal(report.items.find((c) => c.code === "SKU-00002")?.stock, null);
  assert.deepEqual(
    registerRows(report.items, { stock: "empty", q: "" }).map((c) => c.code),
    ["SKU-00001"],
  );
  assert.equal(registerRows(report.items, { stock: "all", q: "Pad Z01" })[0].code, item.code);
  assert.equal(matchRegister(report.items, "00036000291452")?.sku, item.sku);
  assert.deepEqual(item.barcodes, ["036000291452"]);
  assert.ok(!JSON.stringify(report).includes("hidden"));
  for (const call of s.log)
    assert.doesNotMatch(call.fields ?? "", /source_id|email|address|password|\*/i);
  assert.ok(!s.log.some((c) => c.name === "channel_listings"));
});
test("account, membership, store and inventory permissions are rechecked with no silent zeros", async () => {
  const { s, db } = fixture();
  s.permissions.delete("inventory.read");
  const report = await warehouse(db, scope);
  assert.equal(report.totals, null);
  assert.ok(report.items.every((i) => i.stock === null));
  assert.ok(!s.log.some((c) => c.name.startsWith("inventory_")));
  await assert.rejects(warehouse(db, { ...scope, store: foreign }));
  s.permissions.clear();
  await assert.rejects(warehouse(db, scope));
  for (const action of ["revoked", "account", "permission"]) {
    const { db, s } = fixture();
    s.corrupt = (name: string) => {
      if (name === "inventory_balances") {
        if (action === "revoked") s.revoked = true;
        if (action === "account") s.user = alt;
        if (action === "permission") s.permissions.delete("inventory.read");
      }
    };
    await assert.rejects(warehouse(db, scope));
  }
});
test("a missing or inconsistent source blocks totals, including cross-company evidence", async () => {
  for (const problem of [
    "duplicate",
    "partial",
    "drift",
    "store",
    "warehouse",
    "product",
    "line",
    "changed",
    "malformed",
    "foreign",
    "no-count",
  ]) {
    const { s, db } = fixture();
    s.cap = 2;
    let pass = 0;
    if (problem === "no-count") s.missing = "inventory_balances";
    if (problem === "store") s.fail = "merchant_stores";
    s.corrupt = (
      name: string,
      result: {
        data: {
          id: string;
          quantity: number;
          version: number;
          company_id: string;
          released_quantity: number;
          warehouses: { company_id: string };
        }[];
        count: number;
        start: number;
      },
    ) => {
      const [first] = result.data;
      if (!first) return;
      if (name === "inventory_balances") {
        if (problem === "duplicate" && result.start === 2) first.id = keyFor(300001);
        if (problem === "partial" && result.start) result.data = [];
        if (problem === "drift" && result.start) result.count++;
        if (problem === "foreign") first.company_id = other;
        if (problem === "warehouse") first.warehouses.company_id = other;
        if (problem === "malformed") first.quantity = -1;
        if (problem === "changed" && result.start === 0 && ++pass >= 2) first.version++;
      }
      if (problem === "line" && name === "inventory_reservation_lines")
        first.released_quantity = 20;
      if (problem === "product" && name === "catalog_products") first.company_id = other;
    };
    await assert.rejects(warehouse(db, scope), problem);
  }
});
test("scarcity remains visible by SKU and never reduces another SKU's free amount", async () => {
  const { s, db } = fixture();
  s.tables.inventory_balances[0].quantity = 0;
  s.tables.inventory_balances[3].quantity = 23;
  const report = await warehouse(db, { ...scope, store: null });
  assert.equal(report.totals?.shortage, 1);
  assert.equal(report.totals?.free, 23);
  assert.equal(report.items[0].stock?.free, 0);
  assert.equal(report.items[0].stock?.shortage, 1);
});
test("GTINs with a shared canonical id, invalid checks or ambiguous codes never open a different pack", async () => {
  const { s, db } = fixture();
  s.tables.channel_ean_map.push({
    ...s.tables.channel_ean_map[1],
    id: keyFor(16),
    ean: "00036000291452",
  });
  s.tables.channel_ean_map.push({
    ...s.tables.channel_ean_map[1],
    id: keyFor(17),
    ean: "4006381333932",
  });
  const report = await warehouse(db, scope);
  assert.equal(report.items[0].codeIssue, true);
  assert.equal(report.items[1].codeIssue, true);
  assert.equal(matchRegister(report.items, "036000291452"), null);
  assert.equal(matchRegister(report.items, "4006381333932"), null);
  assert.equal(matchRegister(report.items, "sku-00001")?.sku, keyFor(100001));
  assert.deepEqual(report.items[1].barcodes, ["4006381333931"]);
});
test("all SKUs remain searchable beyond both original RPC limits and the provider's page cap", async () => {
  const { s, db } = fixture(1031);
  s.cap = 83;
  const report = await warehouse(db, scope);
  assert.equal(report.items.length, 1031);
  assert.equal(matchRegister(report.items, "SKU-01030")?.title, "Linnen deken 1030");
  assert.equal(registerRows(report.items, { q: "deken 1030", stock: "all" }).length, 1);
  assert.ok(s.log.filter((c) => c.name === "catalog_skus").length >= 13);
  assert.ok(s.log.length < 80, "batch reads, no per SKU calls");
});

import { channel, listing, listingRows, publicationFor } from "../src/lib/catalog/store-register";
test("shop membership, channel, catalogue status and independently recorded publication stay separate", async () => {
  const { s, db } = fixture(1031);
  s.cap = 93;
  const west = await channel(db, scope);
  assert.equal(west.state, "ready");
  assert.equal(west.account?.merchant_store_id, shop);
  assert.equal(west.items.length, 1031);
  assert.equal(west.items[0].publication?.publication_status, "not_ready");
  assert.equal(west.items[0].row.published_quantity, 0);
  assert.equal(publicationFor(west, keyFor(100000)), "not_ready");
  assert.equal(publicationFor(west, keyFor(100001)), null);
  const east = await channel(db, { ...scope, store: second });
  assert.equal(east.items.length, 1);
  assert.equal(east.items[0].row.published_quantity, 700);
  assert.equal(publicationFor(east, keyFor(100000)), "published");
  assert.deepEqual(
    listingRows(west, "SKU-01030", "draft").map((x) => x.row.id),
    [keyFor(501030)],
  );
  assert.equal(listingRows(west, "00036000291452", "all")[0].row.id, keyFor(500000));
  assert.equal(listingRows(west, "Bureaulamp", "all").length, 1);
  assert.ok(!JSON.stringify(west).includes("private@"));
  const one = await listing(db, person, keyFor(500000));
  assert.equal(one.scope.company, org);
  assert.equal(one.scope.store, shop);
  assert.equal(one.item.p?.code, "SKU-00000");
  await assert.rejects(listing(db, person, keyFor(800000)));
  await assert.rejects(listing(db, alt, keyFor(500000)));
  assert.ok(
    s.log.every((r) => !r.fields?.includes("*") && !r.fields?.includes("external_account_id")),
  );
});
test("unknown publication permission is not a negative result and never triggers elevated reads", async () => {
  const { s, db } = fixture();
  s.permissions.delete("listings.read");
  const report = await channel(db, scope);
  assert.equal(report.canReadPublication, false);
  assert.equal(report.items.length, 4);
  assert.equal(publicationFor(report, keyFor(100000)), null);
  assert.ok(!s.log.some((c) => c.name === "borvat_direct_listing_publications"));
  s.permissions.delete("channels.read");
  s.log = [];
  const missing = await channel(db, scope);
  assert.equal(missing.state, "denied");
  assert.ok(!s.log.some((c) => c.name === "channel_accounts"));
  await assert.rejects(listing(db, person, keyFor(500000)));
});
test("a channel's pack size is not a SKU balance, and bundles never inherit a base SKU", async () => {
  const { s, db } = fixture();
  const row = s.tables.channel_listings[0];
  row.sku_id = null;
  row.offer_id = keyFor(41);
  row.units_per_offer = 3;
  const example = {
    id: row.offer_id,
    company_id: org,
    product_id: keyFor(200000),
    base_sku_id: keyFor(100000),
    offer_type: "pack",
    quantity_per_offer: 6,
    status: "active",
    updated_at: sampleTime,
  };
  s.tables.catalog_offers = [example];
  const report = await channel(db, scope);
  assert.equal(report.items[0].offer?.quantity_per_offer, 6);
  assert.equal(report.items[0].row.units_per_offer, 3);
  assert.equal(publicationFor(report, keyFor(100000)), null);
  assert.equal(listingRows(report, "SKU-00000", "all").length, 1);
  example.offer_type = "bundle";
  await assert.rejects(channel(db, scope));
  example.base_sku_id = null;
  example.quantity_per_offer = 1;
  assert.equal((await channel(db, scope)).items[0].p, null);
});
test("foreign, inaccessible, duplicated or changed evidence cannot become an empty list", async () => {
  for (const bad of [
    "bad-company",
    "another-account",
    "another-shop",
    "denied",
    "lost",
    "publication",
    "vanished",
    "reassigned",
  ]) {
    const { s, db } = fixture();
    if (bad === "denied") s.fail = "channel_listings";
    if (bad === "lost") s.missing = "channel_listings";
    if (bad === "vanished") s.tables.catalog_skus.splice(0, 1);
    let n = 0;
    s.corrupt = (name: string, r: { data: Record<string, unknown>[] }) => {
      if (!r.data.length) return;
      if (name === "channel_listings") {
        if (bad === "bad-company") r.data[0].company_id = other;
        if (bad === "another-account") r.data[0].channel_account_id = keyFor(10);
      }
      if (name === "channel_accounts") {
        if (bad === "another-shop" || (bad === "reassigned" && n++ > 0))
          r.data[0].merchant_store_id = second;
      }
      if (bad === "publication" && name === "borvat_direct_listing_publications")
        r.data[0].channel_listing_id = keyFor(590000);
    };
    await assert.rejects(channel(db, scope), bad);
  }
});

import { verifiedStockCsv } from "../src/lib/catalog/warehouse-export";

test("stock report exports the entire current filter once per SKU with text identifiers and neutral formula starts", async () => {
  const { s, db } = fixture(57);
  s.cap = 11;
  s.tables.catalog_products[0].title = ' \t=HYPERLINK("test");\r\nLamp';
  s.tables.catalog_products[1].title = "\u202e@reminder";
  s.tables.catalog_skus[0].code = "0007";
  const member = (await workspaces(db, person))[0];
  const all = await warehouse(db, scope);
  const filter = { stock: "all", q: "" } as const;
  const csv = await verifiedStockCsv(db, scope, member, filter, all.items);
  const lines = csv.split("\r\n");
  assert.equal(lines.length, 59);
  assert.equal(lines.at(-1), "");
  assert.ok(csv.startsWith('\uFEFF"Bedrijf";'));
  assert.ok(csv.includes('"\'036000291452"'));
  assert.ok(csv.includes('"\'0007"'));
  assert.ok(csv.includes('"\'=HYPERLINK(""test""); Lamp"'));
  assert.ok(csv.includes('"\'@reminder"'));
  assert.doesNotMatch(csv, /[\t\u202e]|private@|hidden|Linde Oost|700|Noord France/);
  const lamp = lines.find((l) => l.includes("HYPERLINK"));
  assert.ok(lamp?.includes(';"18";"15";"3";"8";"7";"0"'));
  const empty = { stock: "empty", q: "" } as const;
  const one = await verifiedStockCsv(db, scope, member, empty, registerRows(all.items, empty));
  assert.equal(one.split("\r\n").length, 3);
  assert.match(one, /Pennenbakje|@reminder/);
  assert.doesNotMatch(one, /Lamp/);
  const unknown = { stock: "unknown", q: "" } as const;
  const missing = await verifiedStockCsv(
    db,
    scope,
    member,
    unknown,
    registerRows(all.items, unknown),
  );
  assert.equal(missing.split("\r\n").length, 57);
  assert.match(missing, /;"";"";"";"";"";""\r\n/);
});

test("stock report refuses changed permission, selection, user, scope, label or balance", async () => {
  const { s, db } = fixture();
  const [member, wrong] = await workspaces(db, person);
  const all = await warehouse(db, scope);
  const filter = { stock: "all", q: "" } as const;
  const read = () => verifiedStockCsv(db, scope, member, filter, all.items);
  await assert.rejects(verifiedStockCsv(db, scope, wrong, filter, all.items));
  await assert.rejects(verifiedStockCsv(db, scope, member, filter, all.items.slice(1)));
  await assert.rejects(verifiedStockCsv(db, scope, member, { stock: "all", q: "zzzz" }, []));
  s.permissions.delete("inventory.read");
  await assert.rejects(read());
  s.permissions.add("inventory.read");
  s.user = alt;
  await assert.rejects(read());
  s.user = person;
  s.tables.inventory_balances[0].quantity++;
  await assert.rejects(read());
  s.tables.inventory_balances[0].quantity--;
  s.tables.seller_list_workspaces[0].store_name = "Onduidelijk";
  await assert.rejects(read());
});

test("an exact scan can be exported independently even when the code is a shared prefix", async () => {
  const { s, db } = fixture();
  s.tables.catalog_skus[0].code = "LAMP-1";
  s.tables.catalog_skus[1].code = "LAMP-10";
  const member = (await workspaces(db, person))[0];
  const report = await warehouse(db, scope);
  const sku = matchRegister(report.items, "lamp-1")!;
  const filter = { stock: "all", q: "lamp-1", exact: sku.sku } as const;
  const csv = await verifiedStockCsv(db, scope, member, filter, [sku]);
  assert.match(csv, /LAMP-1"/);
  assert.doesNotMatch(csv, /LAMP-10/);
  const wrong = { ...filter, exact: keyFor(99) };
  await assert.rejects(verifiedStockCsv(db, scope, member, wrong, [sku]));
});
