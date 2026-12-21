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

await review("seller-allowance", async () => {
  for (const [language, width] of [
    ["nl", 1440],
    ["de", 390],
    ["fr", 320],
    ["en", 1024],
    ["ar", 320],
  ]) {
    const page = await begin(language, width);
    const original = page.viewportSize();
    for (const mobile of [320, 360, 375, 390, 412]) {
      await page.setViewportSize({ width: mobile, height: 830 });
      const measurements = await page
        .locator(".mobile-nav button")
        .evaluateAll((buttons) =>
          buttons.map((button) => {
            const range = document.createRange();
            const label = [...button.childNodes].find(
              (n) => n.nodeType === 3 && n.textContent.trim(),
            );
            range.selectNodeContents(label);
            const rect = button.getBoundingClientRect();
            const text = range.getBoundingClientRect();
            return {
              name: label.textContent,
              readable:
                rect.width >= 44 &&
                rect.height >= 44 &&
                text.left >= rect.left - 1 &&
                text.right <= rect.right + 1 &&
                range.getClientRects().length === 1 &&
                text.top >= rect.top - 1 &&
                text.bottom <= rect.bottom + 1 &&
                button.scrollWidth <= button.clientWidth + 1 &&
                rect.left >= 0 &&
                rect.right <= window.innerWidth,
            };
          }),
        );
      assert.equal(measurements.length, 5);
      assert.deepEqual(
        measurements.filter((m) => !m.readable),
        [],
        language + " at " + mobile,
      );
    }
    await page.setViewportSize(original);
    record(
      "all five bottom navigation targets fit on one line at 320, 360, 375, 390 and 412 pixels",
    );
    const change = async (key) => {
      await page.locator(".shop-pick select:visible").selectOption(key);
      await go("invoices");
      await tid("company-week").waitFor();
    };
    const inspect = async (n, cents) => {
      const box = tid("company-week");
      assert.equal(await box.getAttribute("data-quantity"), String(n));
      assert.equal(await box.getAttribute("data-preview"), String(cents));
    };
    await go("invoices");
    await tid("invoice-count").waitFor();
    assert.equal(await tid("company-week").count(), 1);
    await inspect(10, 0);
    await change("atelier");
    await inspect(10, 0);
    assert.equal(await tid("company-export").count(), 0);
    await click("issue-BV-A-1001");
    await choice("delegated");
    assert.ok(await tid("issue-final").isDisabled());
    await click("enable-issue");
    await click("issue-final");
    await tid("document-dialog").waitFor();
    await click("modal-close");
    await inspect(11, 7);
    assert.equal(await tid("invoice-count").inputValue(), "11");
    await tid("company-week").scrollIntoViewIfNeeded();
    await shot("company-count");
    await tid("company-detail").press("Enter");
    await tid("company-lines").waitFor();
    assert.match(await tid("company-lines").innerText(), /TEST-INV-A-14/);
    assert.doesNotMatch(
      await page.locator("main").innerText(),
      /TEST-INV-[NLM]-/,
    );
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      click("company-export"),
    ]);
    const file = await readFile(await download.path(), "utf8");
    assert.match(
      file,
      /\r\nBORVAT_TEST,2026-12-14,2026-12-20,11,TEST-INV-A-14,7,EUR\r\n$/,
    );
    assert.doesNotMatch(file, /TEST-INV-[NLM]-|BV-A-|@/);
    assert.equal(file.split("\r\n").length, 3);
    await shot("company-proof");
    await page.reload();
    await tid("company-week").waitFor();
    await inspect(11, 7);
    record(
      "the 11th company original costs seven test cents. A download contains just one local receipt",
    );
    await change("noord");
    await inspect(11, 7);
    await click("issue-BV-N-1001");
    await choice("delegated");
    assert.ok(await tid("issue-final").isDisabled());
    await click("modal-close");
    await click("company-detail");
    await tid("company-lines").waitFor();
    assert.doesNotMatch(
      await tid("company-lines").innerText(),
      /TEST-INV-[ALM]-/,
    );
    assert.equal(await tid("company-lines").locator("tbody tr").count(), 10);
    await tid("company-period").selectOption({ index: 1 });
    await inspect(0, 0);
    assert.equal(await tid("company-export").count(), 0);
    await change("linde");
    await inspect(10, 0);
    assert.doesNotMatch(await tid("company-week").innerText(), /Noord|Marée/);
    record(
      "week selection, original IDs, seller opt-in and other companies stay isolated",
    );
    await page.evaluate(() =>
      sessionStorage.setItem("borvat.seller.journal.1.atelier", "broken"),
    );
    await page.reload();
    await tid("company-week").waitFor();
    await inspect(10, 0);
    await page.locator(".shop-pick select:visible").selectOption("noord");
    await go("invoices");
    await tid("company-incomplete").waitFor();
    assert.equal(await tid("company-week").count(), 0);
    assert.equal(await tid("estimated-fee").count(), 0);
    await tid("company-incomplete").scrollIntoViewIfNeeded();
    await shot("company-unavailable");
    await click("issue-BV-N-1001");
    await choice("delegated");
    assert.equal(await tid("enable-issue").count(), 0);
    assert.ok(await tid("issue-final").isDisabled());
    await choice("own");
    await tid("own-sample").waitFor();
    await click("modal-close");
    assert.equal(
      await page.evaluate(() =>
        sessionStorage.getItem("borvat.seller.journal.1.atelier"),
      ),
      "broken",
    );
    record(
      "no partial quote when a sibling register is damaged. The document sample stays accessible",
    );
  }
});
