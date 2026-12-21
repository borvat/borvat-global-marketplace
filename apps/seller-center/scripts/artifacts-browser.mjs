import assert from "node:assert/strict";
import {
  begin,
  review,
  tid,
  click,
  record,
  go,
  shot,
} from "./browser-fixture.mjs";

await review("seller-artifacts", async () => {
  for (const [language, width] of [
    ["nl", 1366],
    ["ar", 390],
  ]) {
    const page = await begin(language, width, { localFile: true });
    await shot("direct");
    await click("prepare");
    await click("order-BV-N-1002");
    await tid("order-dialog").waitFor();
    await click("modal-close");
    await go("finance");
    await tid("cash-status").selectOption("open");
    await tid("cash-day").focus();
    await page.keyboard.press("Home");
    assert.equal(
      await tid("cash-available").getAttribute("data-cents"),
      "5000",
    );
    await page.keyboard.press("End");
    assert.equal(
      await tid("cash-available").getAttribute("data-cents"),
      "10000",
    );
    await shot("direct-finance");
    record("open the packaged HTML directly and compare ticket dates");
  }
});
