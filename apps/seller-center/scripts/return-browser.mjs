import assert from "node:assert/strict";
import { translator } from "../src/app.js";
import {
  begin,
  tid,
  click,
  go,
  choice,
  shot,
  record,
  review,
} from "./browser-fixture.mjs";

await review("seller-returns", async () => {
  for (const [language, width] of [
    ["nl", 1440],
    ["de", 390],
    ["fr", 320],
    ["en", 1024],
    ["ar", 320],
  ]) {
    const page = await begin(language, width);
    const t = translator(language);
    const pick = async (id, value) => {
      await tid(id).selectOption(value);
    };
    const journal = () =>
      page.evaluate(
        () =>
          JSON.parse(sessionStorage.getItem("borvat.seller.journal.1.noord"))
            .events,
      );
    const reason = async (id, next) => {
      await tid(id).waitFor();
      assert.equal(await tid(id).getAttribute("data-next"), next);
      assert.ok((await tid(id).textContent()).includes(t(next)));
    };
    await go("returns");
    await page
      .getByRole("button", { name: t("openReturn"), exact: true })
      .click();
    const inputs = tid("new-ticket").locator("select");
    await inputs.nth(0).selectOption("BV-N-984");
    await inputs.nth(1).selectOption("2");
    await click("open-return");
    assert.equal(await tid("pack-check-1").count(), 0);
    await click("receive");
    assert.equal(
      await tid("condition").locator('option[value="mixed"]').count(),
      1,
    );
    await pick("condition", "mixed");
    await click("inspect");
    assert.equal(await tid("pack-check-1").count(), 0);
    await pick("choice", "refund");
    await click("decide");
    await tid("credit").waitFor();
    await click("pack-check-1");
    await tid("pack-scan").fill("0206400000255");
    await tid("pack-scan").press("Enter");
    await tid("pack-mismatch").waitFor();
    assert.ok(await tid("pack-record").isDisabled());
    assert.equal((await journal()).length, 4);
    await shot("wrong-label");
    await tid("pack-scan").fill("00206400000224");
    await tid("pack-scan").press("Enter");
    assert.ok(
      await tid("pack-units").evaluate((e) => e === document.activeElement),
    );
    await tid("pack-units").fill("1");
    await pick("pack-condition", "sealed");
    await click("control-checked");
    await reason("pack-preview", "packReview");
    await tid("pack-units").fill("2");
    await reason("pack-preview", "stockReview");
    assert.equal((await journal()).length, 4);
    await shot("stock-plan");
    await click("pack-record");
    await reason("pack-plan-1", "stockReview");
    assert.equal((await journal()).length, 5);
    await click("modal-close");
    record(
      "a 2 × 2 package case checks label, units, condition and ownership before a reversible preview",
    );
    await go("home");
    await click("today-checks");
    await tid("return-RT-N-104").waitFor();
    assert.equal(await tid("return-RT-N-101").count(), 0);
    await click("return-RT-N-104");
    await click("pack-check-2");
    assert.equal(await tid("pack-scan").inputValue(), "");
    await tid("pack-scan").fill("0206400000224");
    await tid("pack-units").fill("2");
    await pick("pack-condition", "damaged");
    await click("control-checked");
    await reason("pack-preview", "repairReview");
    await click("pack-record");
    await reason("pack-plan-2", "repairReview");
    await reason("pack-plan-1", "stockReview");
    await tid("pack-plan-2").scrollIntoViewIfNeeded();
    await shot("split-check");
    await click("modal-close");
    await go("home");
    assert.equal(await tid("today-checks").count(), 0);
    await go("returns");
    await choice("credited");
    await click("return-RT-N-104");
    await click("pack-check-2");
    await tid("pack-unreadable").check();
    await tid("pack-uncounted").check();
    await pick("pack-condition", "damaged");
    await click("control-both");
    await reason("pack-preview", "safetyReview");
    await click("pack-record");
    await reason("pack-plan-2", "safetyReview");
    assert.ok(
      (await tid("pack-plan-2").textContent()).includes(t("privacyReview")),
    );
    await click("pack-check-2");
    await tid("pack-scan").fill("0206400000224");
    await tid("pack-units").fill("2");
    await pick("pack-condition", "sealed");
    await click("control-checked");
    await reason("pack-preview", "safetyReview");
    assert.ok(
      (await tid("pack-preview").textContent()).includes(t("privacyReview")),
    );
    await click("pack-record");
    await reason("pack-plan-2", "safetyReview");
    const history = await journal();
    assert.equal(history.filter((e) => e.kind === "decision").length, 1);
    assert.deepEqual(
      history
        .filter((e) => e.kind === "checkPack")
        .map((e) => [e.payload.number, e.payload.previous]),
      [
        [1, null],
        [2, null],
        [2, "TEST-Q-N-2"],
        [2, "TEST-Q-N-3"],
      ],
    );
    assert.ok(!JSON.stringify(history).includes("0206400000255"));
    await page.reload();
    await tid("return-RT-N-104").waitFor();
    await go("home");
    assert.equal(await tid("return-alert").count(), 1);
    assert.equal(await tid("return-alert").getAttribute("data-cases"), "1");
    await click("return-alert");
    await tid("return-RT-N-104").waitFor();
    assert.equal(await tid("return-RT-N-103").count(), 0);
    await shot("attention");
    await click("return-RT-N-104");
    await reason("pack-plan-2", "safetyReview");
    await click("pack-history");
    await tid("pack-log").waitFor();
    assert.equal(await tid("pack-log").getByRole("listitem").count(), 4);
    await shot("alerts");
    await click("credit");
    await tid("linked-invoice").waitFor();
    assert.match(await tid("document-dialog").innerText(), /TEST-CR-N-1/);
    await click("modal-close");
    record(
      "only the unassessed pack stays on the task list, earlier warnings, credit and four inspections survive a reload",
    );
    await page.locator(".shop-pick select:visible").selectOption("atelier");
    assert.equal(await tid("return-alert").count(), 0);
    await go("returns");
    assert.equal(await tid("return-RT-N-104").count(), 0);
    assert.ok(!(await page.locator("main").textContent()).includes("TEST-Q-N"));
    await click("return-RT-A-103");
    await pick("condition", "sealed");
    assert.equal(
      await tid("condition").locator('option[value="mixed"]').count(),
      0,
    );
    await click("inspect");
    await pick("choice", "decline");
    await pick("explain", "mismatch");
    await click("decide");
    await click("pack-check-1");
    await tid("pack-scan").fill("0206400000262");
    await tid("pack-units").fill("1");
    await click("control-checked");
    await reason("pack-preview", "rightsReview");
    await click("pack-record");
    await reason("pack-plan-1", "rightsReview");
    assert.equal(await tid("credit").count(), 0);
    await shot("disputed");
    record("same company, separate shop, open dispute still held");
  }
});
