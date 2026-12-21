/** Retain a local receipt in the language used for submission. Acknowledging a
 * notice doesn't authorize a physical return, refund or a warehouse command. */
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import assert from "node:assert/strict";
import { cents } from "./delivery-browser.mjs";
const tid = (p, x) => p.getByTestId(x);
const focus = (loc) =>
  loc.evaluate((el) => el.scrollIntoView({ block: "center" }));
async function saveMessage(page, confirmation) {
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 8000 }),
    tid(confirmation, "save-withdrawal").click(),
  ]);
  assert.match(download.suggestedFilename(), /^BORVAT-[\da-f-]+\.eml$/);
  return readFile(await download.path());
}
const parse = (buffer) =>
  JSON.parse(
    execFileSync(
      "python3",
      [
        "-B",
        "-c",
        `
import json,sys
from email import policy
from email.parser import BytesParser
mail=BytesParser(policy=policy.default).parsebytes(sys.stdin.buffer.read())
assert mail.is_multipart() and not mail.defects
assert set(p.get_content_type() for p in mail.iter_parts())=={"text/html","text/plain"}
print(json.dumps({"lang":mail["Content-Language"],"subject":mail["Subject"],"date":str(mail["Date"]),
"text":mail.get_body(preferencelist=("plain",)).get_content(),"html":mail.get_body(preferencelist=("html",)).get_content()}))
`,
      ],
      { input: buffer, encoding: "utf8" },
    ),
  );
export async function withdrawalJourney({
  tab,
  origin,
  signIn,
  shot,
  pass,
  out,
  watch,
}) {
  const buyer = await tab(390),
    offers = ["demo-offer-22", "demo-offer-24"];
  const stock = async () => {
    const { offers: catalog } = await (
      await fetch(origin + "/api/commerce/catalog")
    ).json();
    return offers.map((id) => catalog.find((p) => p.id === id).available);
  };
  const before = await stock();
  for (const i of [0, 1]) {
    await buyer.goto(
      origin +
        "/product/prd_0" +
        (22 + i * 2) +
        "?country=BE&lang=fr&offer=" +
        offers[i],
    );
    await tid(buyer, "add-to-cart-button").click();
    await tid(buyer, "add-to-cart-notice").waitFor();
  }
  await tid(buyer, "nav-cart").click();
  await tid(buyer, "cart-qty-" + offers[0] + "-increase").click();
  assert.equal(await cents(buyer, "cart-total"), 6085);
  await tid(buyer, "cart-checkout-button").click();
  await tid(buyer, "fill-example").click();
  await tid(buyer, "quote-ready").waitFor();
  assert.equal(await cents(buyer, "checkout-total"), 6085);
  const disclosure = tid(buyer, "checkout-withdrawal-info");
  assert.match(await disclosure.innerText(), /Se rétracter du contrat/);
  assert.match(await disclosure.innerText(), /confirmation au format e-mail/);
  await tid(buyer, "checkout-acceptTest").check();
  await tid(buyer, "place-order-button").click();
  const id = await tid(buyer, "server-order-id").innerText();
  const card = (p) => tid(p, "server-order").filter({ hasText: id });
  const panel = (p) => tid(card(p), "withdrawals-demo-b");
  const open = (p) => tid(card(p), "withdraw-demo-b");
  const receipt = (p, n = 1) => tid(panel(p), "withdrawal-" + n);
  const otherBrowser = await tab(390);
  await otherBrowser.goto(origin + "/?country=BE&lang=fr");
  await tid(otherBrowser, "footer-withdrawal").click();
  const limit = tid(otherBrowser, "guest-session-limit");
  await limit.waitFor();
  assert.match(await limit.innerText(), /autre appareil/);
  assert.equal(await tid(otherBrowser, "server-order").count(), 0);
  assert.equal(await tid(otherBrowser, "server-login").count(), 0);
  await shot(otherBrowser, "fr-BE-withdraw-other-browser-390");
  await otherBrowser.close();
  pass("A new guest browser reaches a clear test-session limit, with no order details and no sign-in requirement.");
  const unpaid = await stock();
  assert.deepEqual(unpaid, [before[0] - 2, before[1] - 1]);
  assert.equal(await open(buyer).count(), 0);
  const admin = await signIn("admin", 1280);
  await tid(card(admin), "simulate-payment").click();
  await card(admin)
    .locator('[data-testid="server-payment"][data-status="succeeded"]')
    .waitFor();
  watch(buyer);
  // A guest can return from the storefront, without opening sign-in first.
  await buyer.goto(origin + "/?country=BE&lang=fr");
  const entry = tid(buyer, "footer-withdrawal");
  assert.equal(await entry.innerText(), "Se rétracter du contrat");
  await entry.click();
  await buyer.waitForURL(/\/requests\?[^#]*country=BE/);
  await card(buyer).waitFor();
  assert.equal(await tid(buyer, "server-login").count(), 0);
  await open(buyer).locator("summary").click();
  assert.ok(await tid(buyer, "withdraw-next").isDisabled());
  await tid(buyer, "withdraw-everything").click();
  const first = tid(buyer, "withdraw-units-" + offers[0]);
  assert.equal(await first.inputValue(), "2");
  await first.fill("3");
  assert.equal(await first.getAttribute("aria-invalid"), "true");
  await open(buyer).getByRole("alert").waitFor();
  await first.fill("1.5");
  assert.ok(await tid(buyer, "withdraw-next").isDisabled());
  assert.ok(await tid(buyer, "withdraw-next").isDisabled());
  await first.fill("1");
  assert.equal(await first.getAttribute("aria-invalid"), "false");
  await focus(open(buyer));
  await shot(buyer, "fr-BE-withdraw-items-390");
  await tid(buyer, "withdraw-next").click();
  await tid(buyer, "withdraw-back").click();
  assert.equal(await first.inputValue(), "1");
  await tid(buyer, "withdraw-next").click();
  await focus(open(buyer));
  await shot(buyer, "fr-BE-withdraw-review-390");
  const stale = await tab(390, buyer.context());
  const view = origin + "/bestelling/" + id + "?country=BE&lang=";
  await stale.goto(view + "nl");
  await open(stale).locator("summary").click();
  await tid(stale, "withdraw-everything").click();
  await tid(stale, "withdraw-next").click();
  watch(buyer);
  await tid(buyer, "withdraw-confirm").click();
  await receipt(buyer).waitFor();
  assert.match(await receipt(buyer).innerText(), /Rétractation reçue/);
  assert.equal(await receipt(buyer).locator("li").count(), 2);
  const when = await receipt(buyer).locator("time").getAttribute("datetime");
  await focus(receipt(buyer));
  await shot(buyer, "fr-BE-withdraw-received-390");
  const cramped = await receipt(buyer)
    .locator("li>bdi,button>bdi")
    .evaluateAll((nodes) =>
      nodes.map(
        (n) =>
          n.getBoundingClientRect().height >
          parseFloat(getComputedStyle(n).lineHeight) * 1.6,
      ),
    );
  assert.deepEqual(cramped, [false, false, false]);
  const file = await saveMessage(buyer, receipt(buyer));
  const data = parse(file);
  assert.equal(data.subject, "Confirmation de rétractation");
  assert.equal(data.lang, "fr-BE");
  for (const value of [
    id,
    "Camion-benne miniature jaune",
    "Tapis de yoga avec sangle",
    when,
  ]) {
    assert.ok(data.text.includes(value));
    assert.ok(data.html.includes(value));
  }
  assert.doesNotMatch(
    data.text + data.html,
    /@|https?:|src=|href=|<script|phone|street|\+32|postalCode|checkout/iu,
  );
  await writeFile(join(out, "fr-BE-withdrawal.eml"), file);
  watch(stale);
  const [conflict] = await Promise.all([
    stale.waitForResponse((res) => res.url().endsWith("/withdraw")),
    tid(stale, "withdraw-confirm").click(),
  ]);
  assert.equal(conflict.status(), 409);
  await open(stale).getByRole("alert").waitFor();
  await stale.reload();
  await receipt(stale).waitFor();
  assert.match(await receipt(stale).innerText(), /Herroeping ontvangen/);
  assert.deepEqual(await saveMessage(stale, receipt(stale)), file);
  await open(stale).locator("summary").click();
  assert.equal(await tid(stale, "withdraw-item-" + offers[1]).count(), 0);
  await tid(stale, "withdraw-item-" + offers[0]).check();
  assert.equal(
    await tid(stale, "withdraw-units-" + offers[0]).getAttribute("max"),
    "1",
  );
  pass(
    "The buyer selects two items before dispatch and receives a French confirmation immediately. A conflicting submission from a second tab cannot overwrite it. The saved email keeps the original language.",
  );
  const shop = await signIn("demo-b", 1280);
  const filter = async (p) => {
    watch(p);
    await tid(p, "order-queue").selectOption("withdrawals");
    const [answer] = await Promise.all([
      p.waitForResponse((r) => r.url().includes("orderQueue=withdrawals")),
      tid(p, "filter-orders").click(),
    ]);
    assert.equal(answer.status(), 200);
  };
  await filter(shop);
  await receipt(shop).waitFor();
  assert.equal(await tid(receipt(shop), "save-withdrawal").count(), 0);
  assert.equal(await tid(shop, "server-order").count(), 1);
  await focus(receipt(shop));
  await shot(shop, "nl-NL-withdraw-inbox-1280");
  await tid(receipt(shop), "withdrawal-seen").click();
  await card(shop).waitFor({ state: "detached" });
  const other = await signIn("demo-a", 860);
  assert.equal(await card(other).count(), 0);
  watch(buyer);
  await buyer.reload();
  await receipt(buyer).locator("time").nth(1).waitFor();
  assert.equal(
    await receipt(buyer).locator("time").first().getAttribute("datetime"),
    when,
  );
  assert.deepEqual(await saveMessage(buyer, receipt(buyer)), file);
  assert.equal(await tid(buyer, "notice-demo-b").count(), 0);
  await tid(buyer, "nav-orders").click();
  await tid(buyer, "order-filters").waitFor();
  await filter(buyer);
  await receipt(buyer).waitFor();
  assert.equal(await tid(buyer, "server-order").count(), 1);
  await open(buyer).locator("summary").click();
  await tid(buyer, "withdraw-item-" + offers[0]).check();
  await tid(buyer, "withdraw-next").click();
  await tid(buyer, "withdraw-confirm").click();
  await receipt(buyer, 2).waitFor();
  assert.equal(await open(buyer).count(), 0);
  assert.equal(await receipt(buyer, 2).locator("li").count(), 1);
  assert.notDeepEqual(await saveMessage(buyer, receipt(buyer, 2)), file);
  assert.deepEqual(await saveMessage(buyer, receipt(buyer)), file);
  assert.equal(await cents(card(buyer), "server-total"), 6085);
  assert.equal(
    await tid(card(buyer), "portion-demo-b").getAttribute("data-state"),
    "reserved",
  );
  assert.deepEqual(await stock(), unpaid);
  await focus(receipt(buyer, 2));
  await shot(buyer, "fr-BE-withdraw-complete-390");
  pass(
    "The owning shop marks its notice as viewed. The buyer keeps both confirmations. The other merchant has no access. Quantities, the EUR 60.85 charge and inventory do not change.",
  );
  return {
    locale: data.lang,
    originalItems: 2,
    units: [2, 1],
    receiptSha256: createHash("sha256").update(file).digest("hex"),
    retainedAcrossLanguageChange: true,
    staleConfirmation: 409,
    localOnly: true,
  };
}
/** Use a completed delivery too. Merchant review is never a prerequisite. */
export async function confirmAfterDelivery({
  buyer,
  seller,
  card,
  offer,
  id,
  shot,
  watch,
  pass,
  out,
}) {
  watch(buyer);
  const open = tid(card(buyer), "withdraw-demo-b");
  await open.locator("summary").click();
  await tid(open, "withdraw-item-" + offer).check();
  assert.equal(await tid(open, "withdraw-units-" + offer).inputValue(), "3");
  await tid(open, "withdraw-next").click();
  await tid(open, "withdraw-confirm").click();
  const receipt = tid(card(buyer), "withdrawal-1");
  await receipt.waitFor();
  const when = await receipt.locator("time").getAttribute("datetime");
  const data = await saveMessage(buyer, receipt);
  const decoded = parse(data);
  assert.equal(decoded.lang, "fr-FR");
  assert.ok(decoded.text.includes(id));
  assert.ok(decoded.text.includes(when));
  assert.ok(decoded.html.includes(when));
  assert.equal(await open.count(), 0);
  assert.equal(await tid(card(buyer), "notice-demo-b").count(), 0);
  assert.equal(
    await tid(card(buyer), "portion-demo-b").getAttribute("data-state"),
    "receipted",
  );
  for (const n of [1, 2]) {
    const parcel = tid(card(buyer), "parcel-demo-b-" + n);
    assert.equal(await parcel.getAttribute("data-state"), "delivered");
    assert.ok(
      when >= (await parcel.locator("time").last().getAttribute("datetime")),
    );
  }
  await writeFile(join(out, "fr-FR-withdrawal.eml"), data);
  await focus(receipt);
  await shot(buyer, "fr-FR-delivered-withdrawal-390");
  watch(seller);
  await tid(seller, "order-queue").selectOption("withdrawals");
  await tid(seller, "filter-orders").click();
  await tid(card(seller), "withdrawal-seen").click();
  await card(seller).waitFor({ state: "detached" });
  watch(buyer);
  await buyer.reload();
  await receipt.locator("time").nth(1).waitFor();
  assert.deepEqual(await saveMessage(buyer, receipt), data);
  pass(
    "After both deliveries the buyer withdraws all three units. The timestamp and local French mailbox copy predate the merchant acknowledgement. No operational return or refund is created.",
  );
  return {
    units: 3,
    locale: decoded.lang,
    reviewedBySeller: true,
    sha256: createHash("sha256").update(data).digest("hex"),
  };
}
