import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  begin,
  tid,
  click,
  choice,
  go,
  shot,
  record,
  review,
} from "./browser-fixture.mjs";

await review("seller-statements", async () => {
  for (const [language, width] of [
    ["nl", 1440],
    ["de", 390],
    ["fr", 320],
    ["en", 1024],
    ["ar", 320],
  ]) {
    const page = await begin(language, width);
    await go("finance");
    assert.equal(await tid("cash-holds").count(), 1);
    assert.equal(await amountOf("cash-next-hold"), "10535");
    assert.equal(await amountOf("payable"), "30012");
    assert.equal(await amountOf("cash-later"), "-7236");
    assert.equal(await tid("cash-active").locator("button").count(), 3);
    assert.equal(await tid("cash-history").count(), 0);
    const exported = async (seller, tag) => {
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        click("cash-week-file"),
      ]);
      assert.equal(
        download.suggestedFilename(),
        "BORVAT-TEST-WEEKS-" + tag + "-2026-12-20.csv",
      );
      const file = await readFile(await download.path(), "utf8");
      assert.doesNotMatch(
        file,
        /@|RT-[NLM]-|BV-|TEST-INV-|test-linde|test-mare/,
      );
      const [header, ...data] = file
        .trim()
        .split("\r\n")
        .map((l) => l.split(","));
      assert.equal(header.length, 18);
      assert.equal(header[17], "remaining_forecast_day");
      assert.equal(data.length, 3);
      assert.ok(
        data.every(
          (r) =>
            r[1] === seller &&
            r[2] === "sample-co-1" &&
            r.length === header.length,
        ),
      );
      const total = (key, filter = () => true) =>
        data
          .filter(filter)
          .reduce((sum, r) => sum + Number(r[header.indexOf(key)]), 0);
      assert.equal(
        String(total("remaining_cents", (r) => r[7] === "next")),
        await amountOf("payable"),
      );
      assert.equal(
        String(total("held_cents")),
        await amountOf("cash-next-hold"),
      );
      return data;
    };
    await tid("cash-holds").scrollIntoViewIfNeeded();
    await shot("impact");
    const before = await exported("test-noord", "N");
    assert.deepEqual(
      before.map((r) => [r[6], r[7], r[13], r[14], r[17]]),
      [
        ["2026-12-16", "next", "10535", "3446", "2026-12-23"],
        ["2026-12-23", "next", "0", "26566", "2026-12-23"],
        ["2026-12-30", "later", "0", "7236", "2026-12-30"],
      ],
    );
    await choice("2026-12-16");
    assert.equal(await tid("cash-week-file").count(), 0);
    assert.equal(await amountOf("cash-week-left"), "3446");
    assert.equal(await amountOf("cash-week-held"), "10535");
    assert.equal(
      await tid("cash-receipts").locator("tbody tr").count(),
      Number(before[0][9]),
    );
    assert.equal(
      await tid("cash-view").locator("time").getAttribute("dateTime"),
      "2026-12-23",
    );
    await tid("cash-view").scrollIntoViewIfNeeded();
    await shot("week");
    await choice("all");
    await tid("cash-week-file").waitFor();
    await page.locator(".shop-pick select:visible").selectOption("atelier");
    await go("finance");
    const other = await exported("test-atelier", "A");
    assert.equal(other[0][13], "11435");
    assert.equal(await amountOf("payable"), "32352");
    assert.equal(
      await page.evaluate(() =>
        sessionStorage.getItem("borvat.seller.journal.1.noord"),
      ),
      null,
    );
    record(
      "Receipt selection and the weekly CSV reconcile by shop, even for two shops of one company",
    );
  }
  const p = await begin("nl", 390, { testClock: true });
  await go("finance");
  await p.clock.fastForward(18 * 86400000 - 1);
  assert.equal(await amountOf("cash-next-hold"), "10535");
  await p.clock.fastForward(1);
  assert.equal(await amountOf("cash-next-hold"), "8040");
  assert.equal(await tid("cash-active").locator("button").count(), 2);
  assert.equal(await tid("cash-history").locator("button").count(), 1);
  assert.doesNotMatch(await tid("cash-active").innerText(), /RT-N-101/);
  assert.match(await tid("cash-history").textContent(), /RT-N-101/);
  assert.equal(
    await p.evaluate(() =>
      sessionStorage.getItem("borvat.seller.journal.1.noord"),
    ),
    null,
  );
  await p.clock.resume();
  await tid("cash-history").locator("summary").click();
  await tid("cash-history").scrollIntoViewIfNeeded();
  await shot("released");
  record(
    "On day twenty a released ticket moves to history. The accepted and received returns remain held",
  );
});
function amountOf(id) {
  return tid(id).getAttribute("data-cents");
}
