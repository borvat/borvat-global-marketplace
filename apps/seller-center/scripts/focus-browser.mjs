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
  saveDesk,
  cutoff,
} from "../src/workflows.mjs";
import { translator } from "../src/app.js";
const day = 86400000;
function sent(count) {
  let s = createDesk();
  const ids = s.orders.slice(0, count).map((o) => o.id);
  for (const kind of ["pick", "pack", "label", "handOver"]) {
    s = dispatch(s, command(s, kind, { ids }));
  }
  return s;
}
async function restored(s, language = "nl", width = 1440) {
  const page = await begin(language, width);
  await page.evaluate(
    (raw) => sessionStorage.setItem("borvat.seller.journal.1.noord", raw),
    saveDesk(s),
  );
  await page.reload();
  await tid("today-open").waitFor();
  return page;
}
// An unclipped button may still split the last letter of a long word
// onto a line of its own. Inspect the painted words after fonts load.
async function primaryActions(page) {
  const size = page.viewportSize();
  for (const width of [320, 360, 375, 390, 414, 480]) {
    await page.setViewportSize({ ...size, width });
    await page.evaluate(() => document.fonts.ready);
    const broken = await page
      .locator(".hero .actions .btn")
      .evaluateAll((buttons) => {
        const errors = [];
        if (buttons.length !== 2) errors.push("missing action");
        for (const button of buttons) {
          const box = button.getBoundingClientRect();
          if (
            box.left < 0 ||
            box.right > innerWidth ||
            button.scrollWidth > button.clientWidth + 1
          )
            errors.push("offscreen action");
          const nodes = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
          while (nodes.nextNode()) {
            const text = nodes.currentNode;
            for (const match of text.data.matchAll(/[\p{L}\p{M}]{2,}/gu)) {
              const word = match[0],
                start = match.index;
              const range = document.createRange();
              range.setStart(text, start);
              range.setEnd(text, start + word.length);
              const rects = [...range.getClientRects()];
              if (
                !rects.length ||
                rects.some(
                  (rect) =>
                    Math.abs(rect.top - rects[0].top) > 1 ||
                    rect.left < box.left - 1 ||
                    rect.right > box.right + 1,
                )
              )
                errors.push(word);
            }
          }
        }
        return errors;
      });
    assert.deepEqual(broken, [], `Primary action at ${width}px`);
  }
  await page.setViewportSize(size);
  record("the two primary actions keep words intact from 320 to 480 pixels");
}
await review("seller-focus", async () => {
  const following = await restored(sent(3));
  assert.equal(await tid("today-open").textContent(), "6");
  assert.equal(await tid("today-due").textContent(), "0");
  await shot("next-cutoff");
  const readHours = await following
    .locator('[role="timer"] strong')
    .first()
    .textContent();
  assert.equal(
    readHours,
    "26",
    "the next open handover is tomorrow, not today",
  );
  assert.equal(
    await tid("dispatch-time").getAttribute("data-cutoff"),
    String(cutoff + day),
  );
  record(
    "handover of the last three due today moves the countdown to the next day",
  );
  const done = await restored(sent(9), "fr", 320);
  assert.equal(await tid("today-open").textContent(), "0");
  assert.equal(await done.getByRole("timer").count(), 0);
  await shot("no-cutoff");
  record("a finished queue has no manufactured deadline");
  for (const [language, width] of [
    ["nl", 1440],
    ["fr", 320],
    ["de", 390],
    ["en", 1024],
    ["ar", 320],
  ]) {
    const t = translator(language);
    const page = await begin(language, width);
    const stored = () =>
      page.evaluate(() =>
        sessionStorage.getItem("borvat.seller.journal.1.noord"),
      );
    const focus = async (kind) => {
      assert.equal(await tid("focus-now").getAttribute("data-kind"), kind);
      assert.equal(
        await page
          .locator("main [data-task]")
          .first()
          .getAttribute("data-task"),
        kind,
      );
    };
    await focus("support");
    await primaryActions(page);
    const first = await tid("focus-now").innerText();
    assert.ok(
      first.includes(t("pendingResponse")) &&
        first.includes("QS-N-1") &&
        first.includes("14:45"),
    );
    await shot("first");
    const measure = async (fn) => {
      await page.evaluate(() => {
        window.sampleClicks = 0;
        if (!window.countingClicks) {
          window.countingClicks = true;
          document.addEventListener(
            "click",
            (event) => {
              if (event.target.closest("button")) window.sampleClicks++;
            },
            true,
          );
        }
      });
      await fn();
      await tid("message-modal").waitFor();
      assert.ok((await tid("message-modal").innerText()).includes("QS-N-1"));
      assert.equal(await stored(), null);
      return page.evaluate(() => window.sampleClicks);
    };
    const viaList = await measure(async () => {
      await page.locator('main [data-task="support"]').click();
      await click("message-QS-N-1");
    });
    await click("modal-close");
    await go("home");
    const direct = await measure(() => click("focus-now"));
    assert.equal(viaList, 2);
    assert.equal(direct, 1);
    await click("template");
    await click("send");
    await focus("orders");
    await shot("dispatch-first");
    await click("notices");
    const tasks = tid("notices-dialog").locator("[data-task]");
    assert.equal(await tasks.first().getAttribute("data-task"), "orders");
    await tasks.first().click();
    assert.equal(await page.locator("tbody tr").count(), 3);
    assert.equal(JSON.parse(await stored()).events.length, 1);
    record(
      "the same earliest brief takes two clicks via the list and one via the priority action. The next group opens exactly three handovers",
    );
    await go("home");
    await page.locator(".shop-pick select:visible").selectOption("atelier");
    await focus("support");
    assert.ok((await tid("focus-now").textContent()).includes("QS-A-1"));
    assert.ok(!(await tid("focus-now").textContent()).includes("QS-N-1"));
    await click("focus-now");
    assert.equal(await tid("message-input").inputValue(), "");
    await click("modal-close");
    record(
      "a sibling shop starts with its own deadlines and no response draft",
    );
  }
  let s = sent(9);
  for (const m of s.messages) {
    s = dispatch(
      s,
      command(s, "reply", {
        id: m.id,
        message: "Wij kijken de levering voor u na.",
      }),
    );
  }
  const q = await restored(s, "nl", 390);
  const job = () => tid("focus-now").getAttribute("data-kind");
  assert.equal(await job(), "inspection");
  await click("focus-now");
  await tid("condition").selectOption("sealed");
  await click("inspect");
  await click("modal-close");
  assert.equal(await job(), "inspection");
  assert.ok(
    (await tid("focus-now").textContent()).includes(
      translator("nl")("decision"),
    ),
  );
  await click("focus-now");
  await tid("choice").selectOption("refund");
  await click("decide");
  await click("modal-close");
  assert.equal(await job(), "pendingChecks");
  await click("focus-now");
  await click("pack-check-1");
  await tid("pack-unreadable").check();
  await tid("pack-uncounted").check();
  await click("control-unknown");
  await click("pack-record");
  await click("modal-close");
  assert.equal(await job(), "invoices");
  const previous = await q.evaluate(() =>
    sessionStorage.getItem("borvat.seller.journal.1.noord"),
  );
  await click("focus-now");
  await tid("issue-modal").waitFor();
  assert.equal(await tid("issue-final").isDisabled(), true);
  await click("modal-close");
  assert.equal(
    await q.evaluate(() =>
      sessionStorage.getItem("borvat.seller.journal.1.noord"),
    ),
    previous,
  );
  record(
    "a remedy stays visible after inspection and leads to a stock check. Opening the next invoice never issues it",
  );
});
