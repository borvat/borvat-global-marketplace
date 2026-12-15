/** Matched offline task: find proof for the example's Sunday parcel from
 * Payouts. Keep both paths replayable. Counts represent scripted gestures,
 * not observed human usability or time saved. */
import assert from "node:assert/strict";
import { preview } from "./offline-preview.mjs";
const prior = process.argv.includes("--baseline");
const direct = process.argv.includes("--payments");
assert.ok(!(direct && prior));
const { open, shot, pass, verify, close } = await preview({
  file: direct ? "BORVAT-Receipts" : "BORVAT-Merchants",
  ready: direct ? "merchant-finance" : "payout-next",
  scope:
    "Offline Sunday handover, Monday report, 16 December due, 20 current orders. " +
    (prior ? "Known-reference path." : "Direct explanation."),
});
try {
  const page = await open();
  const el = (id) => page.getByTestId(id);
  if (!direct) await el("desk-nav-payments").click();
  await el("merchant-finance").waitFor();
  const key = "box-a-1001";
  for (const [mode, lang, width] of [
    [0, "nl-NL", 1280],
    [1, "nl-BE", 390],
    [2, "fr-BE", 320],
    [3, "de-DE", 360],
    [4, "fr-FR", 768],
    [5, "en-NL", 1024],
    [6, "ar-NL", 375],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await el("market").selectOption(String(mode));
    const metrics = await page.evaluate(() => ({
      w: innerWidth,
      dir: document.documentElement.dir,
    }));
    assert.equal(metrics.dir, mode === 6 ? "rtl" : "ltr");
    await page.evaluate(() => {
      window.receiptOps = [];
    });
    if (mode === 0)
      await page.evaluate(() => {
        for (const type of ["click", "input"])
          document.addEventListener(
            type,
            (e) => {
              const target = e.target.closest("[data-testid]");
              if (
                target &&
                ["trace-search", "proof-jump", "proof-toggle"].includes(
                  target.dataset.testid,
                )
              )
                window.receiptOps.push(type);
            },
            true,
          );
      });
    if (prior) {
      await el("trace-search").click();
      await el("trace-search").fill(key);
    } else {
      await el("proof-jump").click();
      assert.equal(
        await el("proof-toggle").evaluate((s) => document.activeElement === s),
        true,
      );
      assert.equal(await el("trace-search").inputValue(), "");
      await el("proof-route").waitFor();
    }
    const actions = await page.evaluate(() => window.receiptOps);
    assert.deepEqual(actions, prior ? ["click", "input"] : ["click"]);
    const due = el(prior ? "trace-due" : "proof-due");
    assert.equal(await due.getAttribute("datetime"), "2026-12-16");
    const report = el(prior ? "trace-reported" : "proof-report");
    assert.equal(
      await report.getAttribute("datetime"),
      "2026-12-07T11:00:00.000Z",
    );
    const received = prior
      ? el("trace-parcel").locator("time").first()
      : el("proof-received");
    assert.equal(
      await received.getAttribute("datetime"),
      "2026-12-06T11:00:00.000Z",
    );
    const panel = el(prior ? "receipt-trace" : "proof-route");
    assert.match(await panel.innerText(), /BOX-A-1001/);
    if (!prior) {
      assert.equal(
        await el("proof-week-end").getAttribute("datetime"),
        "2026-12-06",
      );
      assert.equal(
        await el("proof-alt-due").getAttribute("datetime"),
        "2026-12-23",
      );
      assert.equal(await el("proof-effect").getAttribute("data-cents"), "500");
      assert.equal(
        await el("proof-alt-current").getAttribute("data-cents"),
        "4500",
      );
      assert.equal(
        await el("proof-alt-later").getAttribute("data-cents"),
        "500",
      );
    }
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    assert.equal(
      await panel.evaluate((n) =>
        Array.from(n.querySelectorAll("small,time,bdi,button,p,strong")).some(
          (x) => x.scrollWidth > x.clientWidth + 2 && x.clientWidth > 0,
        ),
      ),
      false,
    );
    pass(
      [
        lang,
        width,
        "actions=" + actions.length,
        "referenceCharacters=" + (prior ? key.length : 0),
        "dates=3/3",
      ].join(" "),
    );
    if (!prior || mode === 0) await shot(page, lang + "-proof", !prior);
    if (prior) await el("trace-clear").click();
    else {
      if (mode === 0) {
        await el("proof-open").click();
        await el("order-dialog").waitFor();
        await page.keyboard.press("Escape");
        await el("order-dialog").waitFor({ state: "detached" });
        await el("proof-toggle").focus();
        await page.keyboard.press("Enter");
        await el("proof-route").waitFor({ state: "hidden" });
        await page.keyboard.press("Space");
        await el("proof-route").waitFor();
      }
      await el("proof-toggle").click();
    }
  }
  if (direct) {
    const arabic = await open(true);
    assert.equal(await arabic.locator("html").getAttribute("dir"), "rtl");
    await arabic.getByTestId("proof-jump").click();
    assert.equal(
      await arabic.getByTestId("proof-due").getAttribute("datetime"),
      "2026-12-16",
    );
    await arabic.getByTestId("desk-nav-simulator").click();
    await arabic.getByTestId("payout-next").waitFor();
    pass(
      "Arabic entry opens the explanation in one action and keeps the calculator available.",
    );
  }
  verify();
} finally {
  await close();
}
