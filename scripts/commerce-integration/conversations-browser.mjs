/** The same bytes must preserve each audience across the market switcher,
 * step navigation, direction changes and menu shortcuts. */
import assert from "node:assert/strict";
import { preview, observeFirstMarket } from "./offline-preview.mjs";
const { open, shot, pass, verify, close } = await preview({
  file: "BORVAT-Conversations",
  ready: "conversation-preview",
  scope:
    "Offline fictional conversations from the synthetic service. View switching demonstrates visibility only. No account access.",
});
try {
  const page = await open();
  const el = (k) => page.getByTestId(k);
  const visible = async (role, ids) => {
    await el("role-" + role).click();
    assert.equal(await el("role-view").getAttribute("data-role"), role);
    assert.equal(await el("visible-count").innerText(), String(ids.length));
    assert.deepEqual(
      await el("exchange").evaluateAll((rows) =>
        rows.map((r) => Number(r.dataset.event)),
      ),
      ids,
    );
    assert.equal(await el("nothing-shared").count(), Number(!ids.length));
    assert.doesNotMatch(
      await el("role-view").innerText(),
      /@|undefined|\[object Object\]|ciphertext|token/iu,
    );
  };
  const matrix = {
    consult: {
      buyer: [0, 3, 4],
      admin: [0, 1, 2, 3, 4],
      seller: [1, 2],
      other: [],
    },
    direct: { buyer: [0, 1, 2], admin: [0, 1, 2], seller: [], other: [] },
    vendor: { buyer: [], admin: [0, 1, 2], seller: [0, 1, 2], other: [] },
  };
  for (const [mode, label, width] of [
    [0, "nl-NL", 1280],
    [1, "nl-BE", 390],
    [2, "fr-BE", 320],
    [3, "de-DE", 360],
    [4, "fr-FR", 768],
    [5, "en-NL", 1024],
    [6, "ar-NL", 390],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await el("market").selectOption(String(mode));
    assert.equal(
      await page.locator("html").getAttribute("dir"),
      mode === 6 ? "rtl" : "ltr",
    );
    if (mode === 0) await shot(page, "start", true);
    for (const [name, roles] of Object.entries(matrix)) {
      await el("path-" + name).click();
      assert.equal(await el("before").isDisabled(), true);
      for (const n of roles.admin) {
        if (n) await el("after").click();
        for (const [role, events] of Object.entries(roles)) {
          await visible(
            role,
            events.filter((i) => i <= n),
          );
          if (name === "consult" && role === "seller" && n === 2)
            await shot(page, label + "-seller", true);
          if (
            name === "consult" &&
            role === "admin" &&
            n === 3 &&
            [0, 6].includes(mode)
          )
            await shot(page, label + "-platform", true);
          if (
            name === "vendor" &&
            role === "seller" &&
            n === 1 &&
            [2, 3, 6].includes(mode)
          )
            await shot(page, label + "-account", true);
        }
      }
      await el("before").click();
      await visible("admin", roles.admin.slice(0, -1));
      await el("after").click();
      await el("after").click();
      assert.equal(await el("before").isDisabled(), true);
    }
    pass(
      label +
        " at " +
        width +
        "px. Correct audience on all 44 role and step combinations. Back and restart preserve scope.",
    );
  }
  await page.setViewportSize({ width: 1344, height: 920 });
  await el("path-consult").click();
  await el("jump-3").click();
  await visible("buyer", [0, 3]);
  await shot(page, "ar-NL-buyer-desktop", true);
  const firstMessages = await observeFirstMarket(page, "conversation-preview");
  for (const lang of [
    "nl-BE",
    "fr-BE",
    "de-DE",
    "fr-FR",
    "en-NL",
    "ar-NL",
    "nl-NL",
  ]) {
    await page.evaluate((locale) => {
      location.hash = "#" + locale;
    }, lang);
    await page.reload();
    await firstMessages(lang === "ar-NL" ? "ar" : lang);
  }
  pass(
    "Every market shortcut has its own language and direction when the first conversation appears.",
  );
  const ar = await open(true);
  assert.equal(await ar.locator("html").getAttribute("dir"), "rtl");
  assert.equal(await ar.getByTestId("market").inputValue(), "6");
  assert.equal(await ar.getByTestId("visible-count").innerText(), "1");
  await shot(ar, "arabic-start", true);
  pass(
    "Both standalone files run offline. The Arabic entry starts in RTL and the Dutch file defaults to NL.",
  );
  verify();
} finally {
  await close();
}
