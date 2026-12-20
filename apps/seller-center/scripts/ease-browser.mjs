/** Count explicit interactions on the same three sample orders. Timings are
 * headless measurements, never estimates of human or physical labour. */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import {
  artifact,
  begin,
  review,
  tid,
  click,
  record,
  go,
} from "./browser-fixture.mjs";

const results = [];
async function measure(page, name, task) {
  await page.evaluate(() => {
    const metrics = { clicks: 0, help: 0, enter: 0, alerts: 0 };
    window.exerciseMetrics = metrics;
    document.addEventListener(
      "click",
      (ev) => {
        if (ev.target.closest("button,input,select")) metrics.clicks++;
        if (ev.target.closest('[data-testid="help"]')) metrics.help++;
      },
      true,
    );
    document.addEventListener(
      "keydown",
      (ev) => {
        if (ev.key === "Enter") metrics.enter++;
      },
      true,
    );
    new MutationObserver((list) => {
      for (const row of list)
        for (const child of row.addedNodes)
          if (child.nodeType === 1 && child.matches('[role="alert"]'))
            metrics.alerts++;
    }).observe(document.body, { subtree: true, childList: true });
  });
  const start = performance.now();
  await task();
  const elapsedMs = Math.round(performance.now() - start);
  const metrics = await page.evaluate(() => window.exerciseMetrics);
  results.push({ name, elapsedMs, ...metrics });
  record(name);
  return metrics;
}

const orders = ["BV-N-1001", "BV-N-1002", "BV-N-1003"];
async function pickCodes(codes, verifyPartial = false) {
  const field = tid("pick-scan");
  for (const [index, code] of codes.entries()) {
    await field.fill(code);
    await field.press("Enter");
    if (verifyPartial && index === 0)
      assert.ok(
        await tid("accept-pick").isDisabled(),
        "one scan must not confirm both packs",
      );
  }
  assert.equal(await tid("accept-pick").isDisabled(), false);
  await click("accept-pick");
}
const sku = ["0206400000255", "0206400000248", "0206400000156"];
async function oneByOne() {
  await click("prepare");
  for (const [index, id] of orders.entries()) {
    await click("order-" + id);
    await click("step-pick");
    await pickCodes(index === 1 ? [sku[1], sku[1]] : [sku[index]], index === 1);
    await click("step-pack");
    await click("step-label");
    await click("step-handOver");
    await click("modal-close");
  }
}
async function together() {
  await click("prepare");
  await tid("select-all").check();
  await click("batch-action");
  await pickCodes([sku[2], sku[1], sku[0], sku[1]]);
  for (let i = 0; i < 3; i++) {
    await tid("select-all").check();
    await click("batch-action");
  }
}

await review("seller-ease", async () => {
  for (const [lang, width] of [
    ["nl", 1440],
    ["de", 390],
    ["fr", 320],
    ["ar", 390],
  ]) {
    const different = await begin(lang, width);
    const separate = await measure(different, lang + " / individual", oneByOne);
    assert.equal(await different.locator("[data-order]").count(), 0);
    await go("home");
    assert.equal(await tid("today-open").innerText(), "6");
    const page = await begin(lang, width);
    const group = await measure(page, lang + " / grouped", together);
    assert.equal(await page.locator("[data-order]").count(), 0);
    await go("home");
    assert.equal(await tid("today-open").innerText(), "6");
    assert.equal(separate.enter, 4);
    assert.equal(group.enter, 4);
    assert.ok(group.clicks < separate.clicks);
    assert.equal(separate.alerts + group.alerts, 0);
    assert.equal(separate.help + group.help, 0);
  }
  await writeFile(
    artifact("interactions.json"),
    JSON.stringify(results, null, 2),
  );
});
