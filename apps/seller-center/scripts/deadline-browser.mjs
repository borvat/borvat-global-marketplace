import assert from "node:assert/strict";
import {
  begin,
  tid,
  click,
  go,
  shot,
  record,
  review,
} from "./browser-fixture.mjs";
import {
  createDesk,
  dispatch,
  command,
  experimentStart,
  saveDesk,
  holdDeadline,
} from "../src/workflows.mjs";
const minute = 60000,
  day = 86400000;
async function jump(page, delta) {
  const prev = await page.evaluate(() => performance.now());
  await page.clock.fastForward(delta);
  assert.equal((await page.evaluate(() => performance.now())) - prev, delta);
}
const journal = (page) =>
  page.evaluate(() => sessionStorage.getItem("borvat.seller.journal.1.noord"));
await review("seller-deadlines", async () => {
  const p = await begin("nl", 1440, { testClock: true });
  const midnight = Date.parse("2026-12-20T23:00:00Z");
  assert.equal(await tid("today-due").textContent(), "3");
  await jump(p, midnight - experimentStart - 1);
  assert.equal(await tid("today-due").textContent(), "3");
  await jump(p, 1);
  assert.equal(await tid("today-due").textContent(), "9");
  await p.clock.resume();
  assert.equal(await tid("today-late").textContent(), "3");
  assert.ok(await tid("empty-sales").isVisible());
  await shot("new-day");
  assert.equal(await journal(p), null);
  await go("invoices");
  assert.equal(await tid("company-week").getAttribute("data-quantity"), "0");
  await p.locator(".shop-pick select:visible").selectOption("atelier");
  await go("invoices");
  assert.equal(await tid("company-week").getAttribute("data-quantity"), "0");
  await p.locator(".shop-pick select:visible").selectOption("noord");
  assert.equal(await tid("today-due").textContent(), "9");
  await click("prepare");
  assert.equal(await p.locator("tbody tr").count(), 9);
  record(
    "midnight in Amsterdam updates due handovers and starts a fresh company allowance without touching the old journal",
  );
  const q = await begin("fr", 320, { testClock: true });
  const seed = createDesk();
  const claim = dispatch(
    seed,
    command(
      seed,
      "openReturn",
      { id: "BV-N-984", qty: 1, reason: "size" },
      seed.at + 13243,
    ),
  );
  await q.evaluate(
    (raw) => sessionStorage.setItem("borvat.seller.journal.1.noord", raw),
    saveDesk(claim),
  );
  await q.reload();
  await tid("today-open").waitFor();
  await go("returns");
  await click("return-RT-N-104");
  await jump(q, holdDeadline(claim.at) - claim.at - 1);
  assert.equal(await tid("hand-in").count(), 1);
  await jump(q, 1);
  assert.equal(await tid("hand-in").count(), 0);
  assert.equal(await journal(q), saveDesk(claim));
  await q.clock.resume();
  await shot("reserve-end");
  record(
    "a fractional-minute ticket expires in the open dialog after twenty calendar days without a write",
  );
  const r = await begin("de", 390, { testClock: true });
  await go("support");
  await click("message-QS-N-1");
  const draft = "Wir prüfen die Zustellung.";
  await tid("message-input").fill(draft);
  await jump(r, 61 * minute);
  assert.equal(await tid("message-input").inputValue(), draft);
  assert.equal(await journal(r), null);
  await click("send");
  assert.equal(
    JSON.parse(await journal(r)).events[0].at,
    experimentStart + 61 * minute,
  );
  await go("home");
  assert.equal(await tid("focus-now").getAttribute("data-kind"), "orders");
  await jump(r, day);
  assert.equal(await tid("focus-now").getAttribute("data-late"), "3");
  await r.clock.resume();
  await shot("overdue");
  record(
    "no reply is sent during a deadline change and the merchant can finish the same draft",
  );
});
