import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function statementJourney({
  tab,
  enter,
  origin,
  shot,
  pass,
  watch,
}) {
  const page = await tab(1440);
  const route = "/api/commerce/merchant-settlement-pages";
  const id = (key) => page.getByTestId(key);
  const seen = [];
  const pending = Promise.withResolvers(),
    release = Promise.withResolvers();
  let stop = true,
    losePage = false,
    loseCurrent = false,
    legacy = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/commerce/merchant-desk") legacy++;
  });
  await page.route(origin + route, async (r) => {
    const input = r.request().postDataJSON();
    const res = await r.fetch({ maxRedirects: 0 });
    const reply = await res.json();
    seen.push({
      action: input.action,
      step: reply.action,
      code: res.status(),
      bytes: (await res.body()).length,
      rows: reply.rows?.length,
    });
    if (stop && reply.action === "finish") {
      pending.resolve("held");
      await release.promise;
    }
    if (
      (losePage && input.action === "page") ||
      (loseCurrent && reply.action === "current")
    )
      return r.fulfill({ status: 200, json: null });
    return r.fulfill({ response: res });
  });
  await page.goto(origin + "/workbench?country=NL");
  const login = enter(page, "demo-a");
  try {
    assert.equal(
      await Promise.race([pending.promise, login.then(() => "too-early")]),
      "held",
    );
    await id("statement-checking").waitFor();
    assert.equal(await id("payout-next").count(), 0);
    assert.equal(await id("desk-download").count(), 0);
    assert.deepEqual(
      seen.map((r) => r.action),
      ["open", "page", "finish"],
    );
    assert.equal(seen[0].rows, 100);
    assert.ok(seen[1].rows >= 12 && seen[1].rows < 100);
    assert.equal(legacy, 0);
  } finally {
    stop = false;
    release.resolve();
  }
  await login;
  await id("merchant-today").waitFor();
  assert.match(await id("payout-next").innerText(), /50,00/);
  assert.match(await id("desk-reserved").innerText(), /50,00/);
  assert.match(await id("desk-waiting").innerText(), /10,00/);
  await shot(page, "nl-statement-overview");
  pass(
    "Both pages are checked before displaying a balance. The EUR 50 hold remains, and EUR 10 waiting for possession is excluded.",
  );
  const rerun = page.waitForResponse(
    (r) =>
      r.url() === origin + route &&
      r.request().postDataJSON().revision &&
      r.request().postDataJSON().action === "open",
  );
  await id("desk-nav-payments").click();
  const confirmed = await rerun;
  assert.equal((await confirmed.json()).action, "current");
  const refreshBytes = (await confirmed.body()).length;
  assert.ok(refreshBytes < 400);
  await id("merchant-finance").waitFor();
  assert.match(await id("sum-afterThis").innerText(), /450,00/);
  assert.match(await id("week-2026-12-16").innerText(), /20/);
  assert.match(await id("week-2026-12-23").innerText(), /90/);
  assert.equal(
    await id("week-2026-12-23").locator(".md-entries button").count(),
    6,
  );
  await id("desk-weeks").scrollIntoViewIfNeeded();
  await shot(page, "nl-statement-weeks");
  pass(
    "The next 90 Monday receipts remain in the December 23 week. Refresh verifies the revision without downloading the rows again.",
  );
  assert.equal(await id("hold-impact").count(), 1);
  assert.match(await id("impact-next").innerText(), /50,00/);
  assert.equal(await id("impact-later").count(), 0);
  assert.equal(await id("impact-uncovered").count(), 0);
  assert.match(
    await id("week-2026-12-16").innerText(),
    /Gereserveerd[^€]*€\s*50,00/,
  );
  const weeklyFile = page.waitForEvent("download");
  await id("desk-weeks-download").click();
  const aggregate = await weeklyFile;
  assert.equal(
    aggregate.suggestedFilename(),
    "BORVAT-TEST-WEEKS-demo-a-2026-12-14.csv",
  );
  const totals = await readFile(await aggregate.path(), "utf8");
  assert.doesNotMatch(totals, /customer|@|BOX-|TEST-DEC02|demo-b|TICKET-/i);
  const weekRows = totals
    .trim()
    .split("\r\n")
    .map((l) => l.split(","));
  assert.equal(weekRows.length, 4);
  assert.ok(weekRows.every((r) => r.length === 18));
  assert.deepEqual(
    weekRows.map((r) => r[17]),
    ["remaining_forecast_day", "", "2026-12-16", "2026-12-23"],
  );
  assert.deepEqual(weekRows[1].slice(10, 17), [
    "5000",
    "0",
    "5000",
    "0",
    "0",
    "0",
    "0",
  ]);
  assert.deepEqual(weekRows[2].slice(6, 17), [
    "2026-12-16",
    "next",
    "20",
    "20",
    "10000",
    "0",
    "0",
    "5000",
    "5000",
    "0",
    "0",
  ]);
  assert.deepEqual(weekRows[3].slice(6, 17), [
    "2026-12-23",
    "later",
    "90",
    "90",
    "45000",
    "0",
    "0",
    "0",
    "45000",
    "0",
    "0",
  ]);
  await id("hold-impact").scrollIntoViewIfNeeded();
  await shot(page, "nl-statement-impact");
  pass(
    "One weekly export separates the old EUR 50 transfer from the current EUR 50 hold and reconciles each of the three receipt weeks. The uncollected parcel is absent.",
  );
  const download = page.waitForEvent("download");
  await id("desk-download").click();
  const file = await download;
  const csv = await readFile(await file.path(), "utf8");
  const entries = csv
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.split(","));
  const deliveries = entries.filter((a) => a[0] === "delivery");
  assert.equal(deliveries.length, 112);
  assert.equal(new Set(deliveries.map((d) => d[4])).size, 112);
  assert.equal(entries.filter((a) => a[0] === "claim").length, 1);
  assert.equal(entries.filter((a) => a[0] === "transfer").length, 1);
  assert.equal(entries.length, 114);
  assert.equal(deliveries.filter((d) => d[6] === "2026-12-16").length, 20);
  assert.equal(deliveries.filter((d) => d[6] === "2026-12-23").length, 90);
  assert.equal(deliveries.filter((d) => !d[6]).length, 1);
  assert.doesNotMatch(
    csv,
    /firstName|email|address|@|demo-b|actor|contact|phone/i,
  );
  const [, , , order] = deliveries.at(100);
  await id("trace-search").fill(order);
  assert.equal(await id("trace-due").getAttribute("dateTime"), "2026-12-16");
  await id("trace-clear").click();
  pass(
    "CSV and on-screen search include orders beyond page one. 112 delivery rows, one claim and one transfer without customer contact fields.",
  );
  assert.equal(await id("shop-help").count(), 1);
  const draft = "Ik wil deze week voor mijn winkel controleren.";
  await id("shop-help-toggle").click();
  await id("shop-help-new").click();
  await id("shop-help-message").fill(draft);
  // Deliver a malformed page over the real local route, keeping the
  // original database and previous revision intact for a clean retry.
  const noEstimate = async () => {
    await id("statement-unavailable").waitFor();
    assert.equal(await id("payout-next").count(), 0);
    assert.equal(await id("merchant-finance").count(), 0);
    assert.equal(await id("desk-download").count(), 0);
    assert.equal(await id("desk-weeks-download").count(), 0);
    assert.equal(await id("desk-nav-orders").count(), 1);
    assert.equal(await id("shop-help").count(), 1);
    assert.equal(await id("shop-help-message").inputValue(), draft);
  };
  await page.setViewportSize({ width: 320, height: 900 });
  losePage = true;
  loseCurrent = true;
  await id("operator-refresh").click();
  await noEstimate();
  await id("statement-unavailable").scrollIntoViewIfNeeded();
  await shot(page, "nl-320-statement-retry");
  const failures = seen.filter((r) => r.action === "page").length;
  assert.ok(failures >= 2);
  losePage = false;
  loseCurrent = false;
  await id("statement-retry").click();
  await id("merchant-finance").waitFor();
  assert.match(await id("payout-next").innerText(), /50,00/);
  assert.equal(legacy, 0);
  await id("desk-weeks").scrollIntoViewIfNeeded();
  await shot(page, "nl-320-statement-weeks");
  pass(
    "A dropped second page removes the previous amounts and CSV at 320 pixels. Refresh restores the same shop and payment view.",
  );
  loseCurrent = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await noEstimate();
  loseCurrent = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await id("merchant-finance").waitFor();
  assert.match(await id("sum-afterThis").innerText(), /450,00/);
  assert.equal(legacy, 0);
  assert.ok(seen.every((r) => r.code === 200));
  assert.equal(await id("shop-help").count(), 1);
  assert.equal(await id("shop-help-message").inputValue(), draft);
  pass(
    "An unreadable background revision hides the forecast. Reconnection restores it without an older endpoint or customer fields.",
  );
  await page.context().close();
  const locales = [];
  for (const [country, lang, width] of [
    ["DE", "de", 390],
    ["BE", "fr", 320],
    ["FR", "fr", 1024],
    ["NL", "en", 800],
    ["NL", "ar", 320],
  ]) {
    const p = await tab(width);
    watch(p);
    await p.goto(origin + "/workbench?country=" + country + "&lang=" + lang);
    await enter(p, "demo-a");
    await p.getByTestId("desk-nav-payments").click();
    await p.getByTestId("merchant-finance").waitFor();
    await p.getByTestId("hold-impact").scrollIntoViewIfNeeded();
    assert.equal(await p.getByTestId("desk-weeks-download").count(), 1);
    await shot(p, lang + "-" + country + "-" + width + "-statement-impact");
    await p.getByTestId("trace-search").fill(order);
    assert.equal(
      await p.getByTestId("trace-due").getAttribute("dateTime"),
      "2026-12-16",
    );
    await p.getByTestId("receipt-trace").scrollIntoViewIfNeeded();
    await shot(p, lang + "-" + country + "-" + width + "-statement-search");
    await p.context().close();
    locales.push({ country, lang, width });
  }
  pass(
    "Search for the off-page receipt returns the same Wednesday in Germany, francophone Belgium and France, plus optional English and Arabic.",
  );
  const other = await tab(390);
  await other.goto(origin + "/workbench?country=NL");
  await enter(other, "demo-b");
  await other.getByTestId("desk-nav-payments").click();
  await other.getByTestId("merchant-finance").waitFor();
  assert.equal(await other.getByTestId("hold-impact").count(), 0);
  assert.equal(await other.getByTestId("desk-weeks-download").count(), 0);
  await other.getByTestId("trace-search").fill(order);
  assert.equal(await other.getByTestId("receipt-trace").count(), 0);
  assert.equal(await other.getByTestId("week-2026-12-16").count(), 0);
  assert.equal(await other.getByTestId("transfer-history").count(), 0);
  assert.match(await other.getByTestId("payout-next").innerText(), /0,00/);
  await other.getByTestId("trace-clear").click();
  await shot(other, "nl-390-statement-other");
  pass(
    "The second shop has no matching receipt, transfer or release from the first.",
  );
  return {
    refreshBytes,
    pages: seen.slice(0, 3),
    exportRows: entries.length,
    weeklyRows: weekRows.length - 1,
    locales,
    legacy,
  };
}
