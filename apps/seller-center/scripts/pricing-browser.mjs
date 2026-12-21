import assert from "node:assert/strict";
import {
  begin,
  click,
  go,
  tid,
  record,
  review,
  shot,
} from "./browser-fixture.mjs";

await review("seller-pricing", async () => {
  for (const [language, width] of [
    ["nl", 1440],
    ["de", 390],
    ["fr", 320],
    ["en", 1024],
    ["ar", 390],
  ]) {
    const page = await begin(language, width);
    await go("products");
    const open = async () => {
      await click("edit-N-5012");
      await tid("model-start").press("Enter");
      await tid("model-sample").waitFor();
    };
    await open();
    assert.equal(await tid("model-output").count(), 0);
    await click("model-sample");
    const inspect = async (floor, profit) => {
      assert.equal(
        await tid("model-output").getAttribute("data-minimum"),
        floor,
      );
      assert.equal(
        await tid("model-output").getAttribute("data-profit"),
        profit,
      );
    };
    await inspect("2620", "341");
    await tid("model-storageCents").fill("");
    assert.equal(await tid("model-output").count(), 0);
    await tid("model-storageCents").fill("0,501");
    assert.equal(await tid("model-output").count(), 0);
    assert.equal(
      await tid("model-storageCents").getAttribute("aria-invalid"),
      "true",
    );
    await tid("model-storageCents").fill(language === "ar" ? "٠٫٥٠" : "0.50");
    await tid("model-feeBase").selectOption("net");
    await inspect("2541", "384");
    await tid("model-feeBase").selectOption("gross");
    await tid("model-targetBps").fill("90");
    await inspect(null, "341");
    assert.equal(await tid("model-copy").count(), 0);
    await tid("model-targetBps").fill("20");
    await tid("price").fill("19,99");
    await inspect("2620", "-18");
    await tid("model-output").scrollIntoViewIfNeeded();
    await shot("pricing-loss");
    await click("model-copy");
    assert.equal(await tid("price").inputValue(), "26,20");
    assert.ok(
      await tid("price").evaluate((input) => document.activeElement === input),
    );
    await inspect("2620", "433");
    assert.equal(await tid("model-copy").count(), 0);
    await click("edit-next");
    await tid("offer-review").waitFor();
    assert.match(await tid("offer-review").innerText(), /26[,.]20/);
    await inspect("2620", "433");
    await shot("pricing-ready");
    await click("modal-close");
    assert.match(
      await page.locator('[data-sku="N-5012"]').innerText(),
      /24[,.]95/,
    );
    record(
      "No implicit amounts, two fee bases, loss, rounding, read back and cancel",
    );
    await open();
    assert.equal(await tid("model-purchaseCents").inputValue(), "");
    await click("model-sample");
    await click("model-copy");
    await click("edit-next");
    await click("edit-next");
    await tid("edit-dialog").waitFor({ state: "detached" });
    await page.reload();
    await tid("catalogue").waitFor();
    assert.match(
      await page.locator('[data-sku="N-5012"]').innerText(),
      /26[,.]20/,
    );
    const logs = await page.evaluate(() =>
      JSON.stringify([sessionStorage, localStorage]),
    );
    assert.doesNotMatch(
      logs,
      /purchaseCents|targetBps|returnsCents|storageCents|feeBase/,
    );
    await open();
    assert.equal(await tid("model-output").count(), 0);
    await click("model-sample");
    assert.equal(await tid("model-copy").count(), 0);
    await click("model-clear");
    assert.equal(await tid("model-output").count(), 0);
    await click("modal-close");
    record(
      "Only a reviewed price persists in the test tab. No input costs survive closing the editor",
    );
  }
});
