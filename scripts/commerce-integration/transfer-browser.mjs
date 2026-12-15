import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const input = (body) => ({
  name: "BORVAT-list.json",
  mimeType: "application/json",
  buffer: Buffer.from(body),
});
export async function transferJourney({ page, shot, lists, full, saved }) {
  const test = (id) => page.getByTestId(id);
  const click = async (id) => test(id).click();
  const privateName = "Transfer 84";
  const outbound = [];
  const monitor = (request) => {
    const content =
      decodeURIComponent(request.url().replace(/\+/g, " ")) +
      " " +
      request.postData();
    if (
      [
        privateName,
        "borvat.shopping-list.v1",
        "budgetCents",
        "BORVAT-list.json",
      ].some((s) => content.includes(s))
    )
      outbound.push("Unexpected preference in request");
  };
  page.on("request", monitor);
  try {
    await click("list-download");
    await test("list-download-confirm").waitFor();
    const received = page.waitForEvent("download");
    await click("list-download-confirm");
    const download = await received;
    assert.equal(download.suggestedFilename(), "BORVAT-list.json");
    const body = await readFile(await download.path(), "utf8");
    const data = JSON.parse(body);
    assert.deepEqual(data, {
      version: "borvat.shopping-list.v1",
      lines: saved.lines,
    });
    assert.doesNotMatch(
      body,
      /budget|country|title|price|address|mail|name|shipping|cart|order|payment/i,
    );
    await click("list-upload");
    const file = test("list-file");
    await file.setInputFiles(
      input(JSON.stringify({ ...data, budgetCents: 100 })),
    );
    await test("file-error").waitFor();
    assert.equal(await test("file-preview").count(), 0);
    // Same products but no such offer. Nothing is dropped or substituted silently.
    const extra = {
      ...data.lines[0],
      skuId: "sku-obsolete",
      offerId: "offer-obsolete",
    };
    await file.setInputFiles(
      input(JSON.stringify({ ...data, lines: [extra, ...data.lines] })),
    );
    await test("file-unavailable").waitFor();
    assert.ok(await test("file-next").isDisabled());
    assert.equal(await test("file-total").count(), 0);
    await test("file-omit").first().click();
    await test("file-total").waitFor();
    assert.equal(
      await test("file-total").getAttribute("data-cents"),
      String(full),
    );
    await page.keyboard.press("Escape");
    await file.waitFor({ state: "detached" });
    assert.deepEqual(await lists(), [saved]);
    await click("list-upload");
    await file.setInputFiles(input(body));
    await test("file-total").waitFor();
    assert.equal(
      await test("file-total").getAttribute("data-cents"),
      String(full),
    );
    await shot("list-file");
    await click("file-next");
    await test("list-name").waitFor();
    assert.equal(await test("list-name").inputValue(), "");
    assert.equal(await test("list-budget").inputValue(), "");
    assert.deepEqual(await lists(), [saved]);
    await test("list-name").fill(privateName);
    await click("list-save");
    await test("list-heading").filter({ hasText: privateName }).waitFor();
    const [added, previous] = await lists();
    assert.deepEqual(previous, saved);
    assert.deepEqual(added.lines, saved.lines);
    assert.notEqual(added.id, saved.id);
    assert.equal(added.country, saved.country);
    assert.equal(added.budgetCents, null);
    await click("list-delete");
    await click("list-delete-yes");
    await test("list-heading").filter({ hasText: saved.name }).waitFor();
    assert.deepEqual(await lists(), [saved]);
    assert.deepEqual(outbound, []);
    return {
      items: added.lines.length,
      bytes: Buffer.byteLength(body),
      recalculated: full,
    };
  } finally {
    page.off("request", monitor);
  }
}

export async function privacyAndHelp({ page, shot, connected }) {
  const test = (id) => page.getByTestId(id);
  await test("studio-scene-sports").click();
  await test("studio-pin-prd_025").click();
  await test("footer-privacy").click();
  await test("clear-studio").click();
  await test("confirm-clear-studio").click();
  await test("studio-erased").waitFor();
  await page.keyboard.press("Escape");
  await test("studio-erased").waitFor({ state: "detached" });
  assert.equal(
    await test("studio-pin-prd_025").getAttribute("aria-pressed"),
    "false",
  );
  await test("footer-returns").click();
  await test("help-returns").waitFor();
  assert.equal(
    await test("help-returns").getByRole("heading").count(),
    connected ? 2 : 0,
  );
  if (connected) {
    assert.match(await test("help-returns").innerText(), /rétract/i);
    await shot("returns-help");
  }
  await page.keyboard.press("Escape");
  await test("help-returns").waitFor({ state: "detached" });
}
