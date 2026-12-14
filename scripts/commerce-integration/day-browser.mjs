/** Confirm the independent clock-change exercise from the extracted ZIP. */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
const tid = (p, name) => p.getByTestId(name);
const panel = (p) => tid(p, "day-check");
const view = (p, name) => tid(panel(p), "day-" + name);
const position = (loc, block = "center") =>
  loc.evaluate((e, block) => e.scrollIntoView({ block }), block);
const stage = (p, value) =>
  p.locator('[data-testid="day-check"][data-stage="' + value + '"]').waitFor();
async function metric(p, what, cents) {
  assert.equal(
    await view(p, what).locator("[data-cents]").getAttribute("data-cents"),
    String(cents),
  );
}
async function history(p, stage, out) {
  const [dl] = await Promise.all([
    p.waitForEvent("download"),
    view(p, "snapshot").click(),
  ]);
  const file = await readFile(await dl.path(), "utf8");
  const data = JSON.parse(file);
  assert.equal(dl.suggestedFilename(), "BORVAT-2026-10-25-" + stage + ".json");
  assert.equal(data.stage, stage);
  assert.equal(data.scope, "isolated-day-check-v1");
  assert.equal(data.report.day, "2026-10-25");
  assert.equal(data.report.hours, 25);
  assert.equal(data.report.lines.length, 6);
  assert.deepEqual(
    data.report.documents.orders.map((x) => x.country),
    ["NL", "BE", "DE", "FR"],
  );
  assert.equal(data.payable, false);
  assert.doesNotMatch(
    file,
    /@|email|phone|name|address|street|postalCode|actor|sim_|rf_|command|password/i,
  );
  await writeFile(join(out, "day-" + stage + ".json"), file);
  return data;
}
export async function dayExercise({ origin, signIn, shot, watch, pass, out }) {
  const first = await signIn("admin", 1280);
  const second = await signIn("appeals", 390);
  const shop = await signIn("demo-a", 390);
  assert.equal(await panel(shop).count(), 0);
  const preview = async (p, country, lang, width, state, label) => {
    watch(p);
    await p.setViewportSize({ width, height: 900 });
    await p.goto(origin + "/workbench?country=" + country + "&lang=" + lang);
    await stage(p, state);
    assert.ok((await panel(p).innerText()).includes(label));
    await position(panel(p), "start");
    await shot(p, lang + "-" + country + "-day-" + state + "-" + width);
  };
  const accept = async (p, expected, next) => {
    watch(p);
    await view(p, "consent").check();
    const [reply] = await Promise.all([
      p.waitForResponse(
        (r) =>
          r.url().endsWith("/admin/day-check") &&
          r.request().method() === "POST",
      ),
      view(p, "approve").click(),
    ]);
    assert.equal(reply.status(), expected);
    await stage(p, next);
  };
  await preview(
    second,
    "DE",
    "de",
    390,
    "provider",
    "Zwei Abweichungen bei gleicher Summe",
  );
  watch(first);
  await stage(first, "provider");
  assert.equal(await view(first, "change").count(), 2);
  await metric(first, "metric-0", 12880);
  await metric(first, "metric-1", 12880);
  await metric(first, "metric-2", 12878);
  await metric(first, "gap-1", 0);
  await metric(first, "gap-2", -2);
  assert.ok(await view(first, "approve").isDisabled());
  await position(panel(first), "start");
  await shot(first, "nl-NL-day-provider-1280");
  const before = await history(first, "provider", out);
  assert.equal(before.report.providerMatched, false);
  assert.equal(before.report.mismatches, 2);
  assert.deepEqual(
    before.opening.differences.map((x) => x.provider - x.shop).sort(),
    [-1, 1],
  );
  const lines = view(first, "movements");
  await lines.locator("summary").click();
  assert.equal(await view(first, "line").count(), 6);
  const times = await view(first, "line").locator("time").allTextContents();
  assert.equal(times.filter((x) => x.startsWith("02:30")).length, 2);
  assert.notEqual(times[1], times[3]);
  await position(lines, "start");
  await shot(first, "nl-NL-day-hours-1280");
  const pick = view(first, "line").nth(1).getByRole("button");
  await pick.click();
  const id = before.report.documents.orders[1].id;
  await first.waitForFunction(
    (order) =>
      document.querySelector('[data-testid="order-number"]')?.value === order,
    id,
  );
  assert.equal(await tid(first, "server-order-id").innerText(), id);
  assert.equal(await tid(first, "server-order").count(), 1);
  pass(
    "Across four markets a 25-hour exercise contains two different 02:30 payments, six movements and a direct link to the matching order. Two opposite cent errors keep the day open despite a zero total difference.",
  );
  await accept(first, 200, "bank");
  await accept(second, 409, "bank");
  await panel(second).getByRole("alert").waitFor();
  assert.equal(await view(second, "approve").count(), 0);
  await position(panel(second), "start");
  await shot(second, "de-DE-day-stale-390");
  await preview(first, "BE", "fr", 390, "bank", "Le virement est incomplet");
  await metric(first, "gap-2", -2);
  await metric(first, "supplement", 2);
  await position(view(first, "supplement"));
  await shot(first, "fr-BE-day-supplement-390");
  const bank = await history(first, "bank", out);
  assert.equal(bank.history.length, 1);
  assert.equal(bank.report.providerMatched, true);
  assert.equal(bank.report.bankMatched, false);
  assert.equal(bank.report.received, 12878);
  assert.deepEqual(bank.proposal.receipt, {
    id: "LAB-BANK-02",
    amountCents: 2,
  });
  await accept(first, 200, "close");
  await metric(first, "gap-2", 0);
  assert.equal(await view(first, "approve").count(), 0);
  pass(
    "Only the revised provider extract can resolve the offsetting entries. The other administrator's stale copy is rejected. The two-cent supplemental bank receipt remains a separate check.",
  );
  await preview(first, "BE", "nl", 360, "close", "Beide opgaven komen overeen");
  await preview(
    second,
    "FR",
    "fr",
    1280,
    "close",
    "Les deux relevés concordent",
  );
  const records = view(second, "documents");
  await records.locator("summary").click();
  assert.equal(await view(second, "order").count(), 4);
  await position(records, "start");
  await shot(second, "fr-FR-day-documents-1280");
  await accept(second, 200, "complete");
  await preview(second, "NL", "nl", 1280, "complete", "Dag gecontroleerd");
  const log = view(second, "timeline");
  await log.locator("summary").click();
  assert.equal(await view(second, "event").count(), 3);
  assert.equal(await view(second, "change").count(), 2);
  await position(log);
  await shot(second, "nl-NL-day-history-1280");
  const done = await history(second, "complete", out);
  assert.deepEqual(done.report.shop, {
    captured: 18765,
    refunded: 5785,
    fees: 100,
    net: 12880,
  });
  assert.equal(done.report.received, 12880);
  assert.equal(done.report.documents.netFee, 1249);
  assert.equal(done.report.matched, true);
  assert.equal(done.source, before.source);
  assert.deepEqual(done.opening, before.opening);
  assert.deepEqual(
    done.history.map((x) => x.independent),
    [false, false, true],
  );
  assert.equal(new Set(done.history.map((x) => x.signature)).size, 3);
  assert.equal(await view(second, "approve").count(), 0);
  await preview(first, "NL", "en", 390, "complete", "Day reviewed");
  await preview(first, "NL", "ar", 320, "complete", "تمّت مطابقة اليوم");
  pass(
    "A different administrator verifies the corrected EUR 128.80 total. The exported review keeps the original entries, correction history and independent bank receipts without a customer address, external identifier or payout.",
  );
  return {
    date: done.report.day,
    orders: 4,
    hours: 25,
    movements: 6,
    shop: done.report.shop,
    provider: done.report.provider,
    initialBank: before.report.received,
    finalBank: done.report.received,
    netFee: done.report.documents.netFee,
    originalDifferences: [1, -1],
    unchangedSource: true,
    stale: 409,
    payout: false,
  };
}
