import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SellerWeeklyPreviewBody } from "../src/components/commercial/operations/seller-weekly-preview";
import { readDesk } from "../src/lib/commercial/merchant-desk";
import { settlement } from "../../../packages/markets/settlement.mjs";

const asOf = Date.parse("2026-12-14T11:00:00Z");
const base = { seller: "test-seller", company: "test-company", asOf };
const summary = (sales = []) =>
  readDesk({ name: base.seller, tasks: [], summary: settlement({ ...base, sales }) }, base.seller)
    .summary;
const render = (data, language = "nl") =>
  renderToStaticMarkup(
    createElement(SellerWeeklyPreviewBody, {
      summary: data,
      language,
      money: (cents) => (cents / 100).toFixed(2) + " EUR",
    }),
  );
const sale = {
  seller: base.seller,
  company: base.company,
  currency: "EUR",
  state: "matched",
  order: "order-1",
  createdAt: Date.parse("2026-12-05T11:00Z"),
  grossCents: 5000,
  feeCents: 500,
  claims: [],
  parts: [
    {
      parcel: "parcel-1",
      receivedAt: Date.parse("2026-12-06T22:59Z"),
      grossCents: 2000,
      feeCents: 200,
    },
    {
      parcel: "parcel-2",
      receivedAt: Date.parse("2026-12-06T23:00Z"),
      grossCents: 3000,
      feeCents: 300,
    },
  ],
};

test("the protected weekly projection shows each original receipt week and expected due date", () => {
  const view = render(summary([sale]));
  assert.match(view, /Testgegevens, geen echte uitbetaling/);
  assert.match(view, /tweede woensdag/);
  assert.match(view, /Tijd in Amsterdam/);
  assert.deepEqual(
    [...view.matchAll(/dateTime="([\d-]+)"/g)].map((m) => m[1]),
    ["2026-12-16", "2026-11-30", "2026-12-06", "2026-12-23", "2026-12-07", "2026-12-13"],
  );
  assert.match(view, /18.00 EUR/);
  assert.match(view, /27.00 EUR/);
  assert.doesNotMatch(view, /order-1|parcel-1|test-company|<button/);
});

test("no payout dates or amounts appear during loading, failure, empty or blocked review", () => {
  const blocked = summary([{ ...sale, state: "review" }]);
  assert.equal(blocked.blocked, true);
  for (const context of [undefined, null, summary(), blocked]) {
    const view = render(context, "ar");
    assert.doesNotMatch(view, /dateTime=| EUR|<button/);
  }
  assert.match(render(blocked, "ar"), /لم يتأكد أي مبلغ/);
  assert.match(render(summary(), "ar"), /ثاني أربعاء/);
});
