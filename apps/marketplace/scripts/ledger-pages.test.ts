import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import { readLedger, salesReport } from "../src/lib/profitability/read-ledger";

const seller = "user1";
const period = { fromIso: "2026-12-01T00:00:00Z", toIso: "2027-01-01T00:00:00Z" };
function rows(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: "row" + i,
    seller_id: seller,
    commerce_seller_id: "s1",
    product_id: "cup",
    offer_id: "blue",
    reel_id: null,
    order_id: "o" + i,
    entry_type: "revenue",
    amount_cents: 500,
    currency: "EUR",
    vat_treatment: "included_in_revenue",
    confirmed_zero: false,
    source: "ledger",
    external_ref: "entry" + i,
    occurred_at: "2026-12-14T11:00:00Z",
    other: "not-for-reports",
  }));
}
function fixture(list = rows(5100), mode = "", cap = 250) {
  const log: URL[] = [];
  let verified = 0;
  const reader = createClient<Database>("http://127.0.0.1:4148", "local-test", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const address = new URL(String(url)),
          p = address.searchParams;
        assert.equal(address.origin, "http://127.0.0.1:4148");
        log.push(address);
        assert.equal(init?.method, "GET");
        if (address.pathname.endsWith("/seller_commerce_identities")) {
          verified++;
          const linked =
            mode === "moved" && verified > 1
              ? ["s2", "s3"]
              : mode === "repeated"
                ? ["s1", "s1"]
                : mode === "contact"
                  ? ["s1", "buyer@example.invalid"]
                  : ["s1", "s2"];
          return Response.json(
            mode === "inactive"
              ? []
              : linked.map((id) => ({
                  seller_id: seller,
                  commerce_seller_id: id,
                  active: true,
                })),
            { headers: { "Content-Range": mode === "inactive" ? "*/0" : "0-1/2" } },
          );
        }
        assert.ok(address.pathname.endsWith("/seller_profitability_ledger"));
        const at = Number(p.get("offset") ?? 0);
        if (mode === "fail" && at > 0)
          return Response.json({ message: "private" }, { status: 400 });
        const data = list.slice(at, at + Math.min(Number(p.get("limit")), cap));
        if (mode === "duplicate" && at > 0) data[0] = list[0];
        if (mode === "short" && at > 0) data.length = 0;
        const count = list.length + Number(mode === "drift" && at > 0);
        const range = data.length ? `${at}-${at + data.length - 1}/${count}` : "*/" + count;
        return Response.json(data, {
          headers: mode === "no-count" ? {} : { "Content-Range": range },
        });
      },
    },
  });
  return { reader, log };
}
test("a server cap below the requested page size and more than 5,000 postings do not truncate the ledger", async () => {
  const { reader, log } = fixture();
  const entries = await readLedger(reader, seller, period);
  assert.equal(entries.length, 5100);
  assert.equal(log.length, 2 + Math.ceil(5100 / 250));
  for (const [i, url] of log.entries()) {
    const p = url.searchParams;
    assert.equal(p.get("seller_id"), "eq." + seller);
    assert.doesNotMatch(p.get("select") ?? "", /\*|recorded_by|other/);
    if (!i || i === log.length - 1) {
      assert.ok(url.pathname.endsWith("/seller_commerce_identities"));
      assert.equal(p.get("active"), "eq.true");
      continue;
    }
    assert.ok(p.get("commerce_seller_id")?.startsWith("in."));
    assert.equal(Number(p.get("offset")), (i - 1) * 250);
    assert.match(p.get("order") ?? "", /occurred_at.*id/);
    assert.deepEqual(p.getAll("occurred_at"), ["gte." + period.fromIso, "lt." + period.toIso]);
  }
  assert.doesNotMatch(JSON.stringify(entries[0]), /not-for-reports/);
  assert.equal(salesReport(entries)[0].revenue_cents, 2550000);
});
test("verify the same unique, safe shop links after the last page, even when counts agree", async () => {
  for (const mode of ["moved", "repeated", "contact"]) {
    const { reader } = fixture(rows(4), mode, 2);
    await assert.rejects(readLedger(reader, seller, period), undefined, mode);
  }
});
test("no partial report after dropped, repeated or changing pages, and no data from an unlinked shop", async () => {
  for (const mode of ["drift", "short", "fail", "no-count", "duplicate", "inactive"]) {
    const { reader } = fixture(rows(4), mode, 2);
    await assert.rejects(readLedger(reader, seller, period), undefined, mode);
  }
  assert.deepEqual(await readLedger(fixture([]).reader, seller, period), []);
  for (const change of [
    { seller_id: "another" },
    { commerce_seller_id: "other" },
    { order_id: null },
    { amount_cents: "10" },
    { confirmed_zero: "false" },
    { occurred_at: period.toIso },
    { occurred_at: "2026-11-28T15:00:00Z" },
    { entry_type: "tax" },
  ]) {
    await assert.rejects(
      readLedger(fixture([{ ...rows(1)[0], ...change }]).reader, seller, period),
      undefined,
      JSON.stringify(change),
    );
  }
  const env = fixture();
  await assert.rejects(readLedger(env.reader, "", period));
  await assert.rejects(readLedger(env.reader, seller, { ...period, toIso: period.fromIso }));
  assert.equal(env.log.length, 0);
});
test("sales are a shop and currency-specific record of revenue, with no invented units or buyer identifiers", () => {
  const items = rows(6);
  items[1].commerce_seller_id = "s2";
  items[1].amount_cents = 400;
  items[2].entry_type = "shipping";
  items[2].amount_cents = 250;
  items[3].order_id = items[0].order_id;
  items[4].currency = "GBP";
  items[4].amount_cents = 127;
  items[5].entry_type = "returns_refunds";
  const { reader } = fixture(items);
  return readLedger(reader, seller, period).then((entries) => {
    const report = salesReport(entries);
    assert.deepEqual(
      report.map((r) => [r.shop, r.currency, r.revenue_cents, r.revenue_orders]),
      [
        ["s1", "EUR", 1000, 1],
        ["s1", "GBP", 127, 1],
        ["s2", "EUR", 400, 1],
      ],
    );
    assert.doesNotMatch(
      JSON.stringify(report),
      /external_ref|ledger|user1|order_id|items_sold|shipping|private/,
    );
  });
});
