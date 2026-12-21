import assert from "node:assert/strict";
import {
  begin,
  go,
  tid,
  click,
  shot,
  review,
  record,
} from "./browser-fixture.mjs";
await review("seller-local", async () => {
  const page = await begin("nl", 375, { split: true });
  await shot("home");
  await go("orders");
  await click("order-BV-N-1002");
  await shot("detail");
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "detached" });
  for (const lang of ["ar", "de", "fr", "en", "nl"]) {
    await tid("language").selectOption(lang);
    await page
      .locator(
        'html[lang="' +
          lang +
          '"][dir="' +
          (lang === "ar" ? "rtl" : "ltr") +
          '"]',
      )
      .waitFor({ state: "attached" });
    await shot("orders-" + lang, { photo: false });
  }
  record("loopback assets, keyboard and locale switch in one tab");
  await page.evaluate(() => {
    sessionStorage.setItem(
      "borvat.seller.ui.1",
      JSON.stringify({ lang: ["ar"], shop: ["mare"], page: "removed" }),
    );
    sessionStorage.setItem("borvat.seller.journal.1.noord", "partial");
  });
  await page.reload();
  await page.locator("main h1").waitFor({ timeout: 3000 });
  assert.equal(await page.locator("html").getAttribute("lang"), "nl");
  await page.locator('main [role="alert"]').waitFor();
  await shot("corrupted-session");
  await go("products");
  await click("import");
  await click("batch-sample");
  await click("batch-next");
  await click("batch-next");
  assert.equal(
    await page.evaluate(() =>
      sessionStorage.getItem("borvat.seller.journal.1.noord"),
    ),
    "partial",
  );
  await go("settings");
  await click("reset");
  await click("reset-confirm");
  assert.deepEqual(
    await page.evaluate(
      () =>
        JSON.parse(sessionStorage.getItem("borvat.seller.journal.1.noord"))
          .events,
    ),
    [],
  );
  record(
    "invalid preferences ignored, damaged journal retained until explicit workspace reset",
  );
});
