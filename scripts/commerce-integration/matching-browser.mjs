import assert from "node:assert/strict";

const tid = (p, k) => p.getByTestId(k);
const receipt = "LAB-PLANT";
const other = "LAB-PAIR";
const pot = "sku-prd_006-medium";
const initialPot = "demo-offer-6-medium";
const pack = "sku-pack-2-prd_001";
const key = (card) => "receipt-" + card;
const phase = (p, id, name) =>
  p
    .locator('[data-testid="' + key(id) + '"][data-state="' + name + '"]')
    .waitFor();
const idle = (p) => p.locator('main[aria-busy="false"]').waitFor();
const update = async (page) => {
  await tid(page, "operator-refresh").click();
  await idle(page);
};
const wait = (p, seller, name) =>
  p
    .locator(
      '[data-testid="portion-' + seller + '"][data-state="' + name + '"]',
    )
    .waitFor();
const number = async (p, test) =>
  Number((await tid(p, test).innerText()).replace(/\D/g, ""));

export async function matchingJourney({
  origin,
  tab,
  signIn,
  watch,
  pass,
  shot,
}) {
  const capture = async (p, label, id) => {
    watch(p);
    await tid(p, id).evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(p, label);
  };
  const compareCodes = async (panel) => {
    const numbers = tid(panel, "match-comparison")
      .locator("bdi:visible")
      .filter({ hasText: /^[0-9]{14}$/ });
    assert.equal(await numbers.count(), 2);
    for (const code of await numbers.all()) {
      assert.equal(
        await code.evaluate((node) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return range.getClientRects().length;
        }),
        1,
        "Read either GTIN without a line break",
      );
    }
  };
  const visible = async () => {
    const r = await fetch(origin + "/api/commerce/catalog");
    assert.equal(r.status, 200);
    const payload = await r.json();
    assert.equal(JSON.stringify(payload).includes("TEST-CARD-"), false);
    return payload.offers;
  };
  const originals = await visible();
  assert.equal(originals.length, 35);
  const available = async (id) =>
    (await visible()).find((o) => o.id === id).available;
  const a = await signIn("demo-a", 390);
  const b = await signIn("demo-b", 390);
  const admin = await signIn("admin", 1440);
  assert.equal(await tid(admin, "catalog-matching").count(), 0);
  watch(a);
  await phase(a, receipt, "open");
  assert.equal(await tid(a, key(other)).count(), 0);
  assert.equal(await tid(b, key(receipt)).count(), 0);
  assert.equal(await tid(a, "label-gtin").innerText(), "02098406000029");
  await tid(a, "match-code").fill("2098406000028");
  await tid(a, "match-price").fill("27,95");
  await tid(a, "match-submit").click();
  await tid(a, "match-error").waitFor();
  await phase(a, receipt, "open");
  await tid(a, "match-code").fill("2098406000029");
  await tid(a, "match-sku").selectOption("sku-prd_006");
  await tid(a, "match-pack").fill("2");
  await tid(a, "match-submit").click();
  await phase(a, receipt, "submit");
  await compareCodes(tid(a, key(receipt)));
  await capture(a, "nl-NL-wrong-size", "match-comparison");
  watch(admin);
  await update(admin);
  await phase(admin, receipt, "submit");
  const conflict = tid(admin, key(receipt));
  assert.equal(await tid(conflict, "match-approve").count(), 0);
  assert.match(await conflict.innerText(), /uitvoering wijkt af/i);
  assert.match(await conflict.innerText(), /per verpakking wijkt af/i);
  await compareCodes(conflict);
  await capture(admin, "nl-NL-catalog-conflict", key(receipt));
  await tid(conflict, "match-return").click();
  await conflict.waitFor({ state: "detached" });
  assert.deepEqual(await visible(), originals);
  watch(a);
  await update(a);
  await phase(a, receipt, "return");
  assert.equal(await tid(a, "match-price").inputValue(), "27,95");
  await tid(a, "match-sku").selectOption(pot);
  await tid(a, "match-pack").fill("1");
  await tid(a, "match-submit").click();
  await phase(a, receipt, "submit");
  pass(
    "Only the intended shop sees its receipt. A bad check digit stays in the form. A valid GTIN with the wrong size and pack must be returned, with no new public offer.",
  );
  watch(b);
  await b.goto(origin + "/workbench?country=BE&lang=fr");
  await phase(b, other, "open");
  await tid(b, "match-code").fill("2098406000043");
  await tid(b, "match-price").fill("1450,00");
  await capture(b, "fr-BE-received-pair", key(other));
  await tid(b, "match-submit").click();
  await phase(b, other, "submit");
  await tid(b, "match-withdraw").click();
  await phase(b, other, "withdraw");
  await tid(b, "match-submit").click();
  await phase(b, other, "submit");
  const sizes = [];
  for (const [country, lang, width] of [
    ["DE", "de", 320],
    ["FR", "fr", 390],
    ["NL", "en", 390],
    ["NL", "ar", 320],
    ["BE", "nl", 768],
    ["BE", "fr", 390],
  ]) {
    const p = await tab(width, admin.context());
    watch(p);
    await p.goto(origin + "/workbench?country=" + country + "&lang=" + lang);
    await phase(p, receipt, "submit");
    await phase(p, other, "submit");
    assert.equal(await p.evaluate(() => innerWidth), width);
    assert.ok(await tid(tid(p, key(other)), "match-approve").isDisabled());
    if (lang !== "nl")
      assert.ok(
        !(await tid(p, "catalog-matching").innerText()).includes(
          "Artikelkoppelingen",
        ),
      );
    await compareCodes(tid(p, key(other)));
    await capture(p, lang + "-" + country + "-review-pair", key(other));
    sizes.push([country, lang, width]);
    await p.close();
  }
  watch(admin);
  await update(admin);
  for (const id of [receipt, other]) {
    await phase(admin, id, "submit");
    const panel = tid(admin, key(id));
    const button = tid(panel, "match-approve");
    assert.ok(await button.isDisabled());
    await tid(panel, "match-verify").check();
    assert.ok(await button.isEnabled());
    await button.click();
    await panel.waitFor({ state: "detached" });
    await idle(admin);
  }
  assert.deepEqual(await visible(), originals);
  pass(
    "A corrected pot and a second shop's two-piece pack are linked to their distinct master SKUs, with separate review across four markets. Both offers remain drafts.",
  );

  const drafts = [];
  for (const [seller, id] of [
    [a, receipt],
    [b, other],
  ]) {
    watch(seller);
    await update(seller);
    await phase(seller, id, "match");
    await tid(seller, "match-show-offer").click();
    const draft = seller.locator('[data-testid^="server-submit-BVT-MATCH-"]');
    await draft.waitFor();
    assert.equal(await draft.count(), 1);
    const offer = (await draft.getAttribute("data-testid")).slice(
      "server-submit-".length,
    );
    drafts.push(offer);
    await draft.click();
    await idle(seller);
    await draft.waitFor({ state: "detached" });
  }
  assert.equal(new Set(drafts).size, 2);
  assert.deepEqual(await visible(), originals);
  watch(admin);
  await update(admin);
  for (const id of drafts) {
    const publish = tid(admin, "server-publish-" + id);
    await publish.click();
    await publish.waitFor({ state: "detached" });
    await idle(admin);
  }
  const [aPot, bPack] = drafts;
  const publicData = await visible();
  assert.equal(publicData.length, 37);
  assert.deepEqual(
    publicData.filter((o) => !drafts.includes(o.id)),
    originals,
  );
  assert.deepEqual(
    publicData
      .filter((o) => o.sku === pot)
      .map((o) => [o.seller, o.price, o.available])
      .sort(),
    [
      ["demo-a", 2795, 5],
      ["demo-b", 2995, 20],
    ],
  );
  assert.deepEqual(
    publicData
      .filter((o) => o.sku === pack)
      .map((o) => [o.seller, o.pack, o.available])
      .sort(),
    [
      ["demo-a", 2, 6],
      ["demo-b", 2, 3],
    ],
  );
  assert.equal(publicData.filter((o) => o.sku === "sku-prd_006").length, 1);
  assert.equal(publicData.filter((o) => o.sku === "sku-prd_001").length, 2);
  const getSkuCount = new Set(publicData.map((o) => o.sku)).size;
  assert.equal(getSkuCount, new Set(originals.map((o) => o.sku)).size);
  pass(
    "Separate publication adds two offers, zero additional SKUs. Five medium pots belong to A and twenty to B. Six physical units mean three two-piece packs at shop B.",
  );
  const reserve = async ({
    product,
    id,
    seller,
    price,
    total,
    otherId,
    expected,
    lang,
    country,
    qty,
  }) => {
    const buyer = await tab(390);
    const stock = await available(id),
      untouched = await available(otherId);
    await buyer.goto(
      origin +
        "/product/" +
        product +
        "?country=" +
        country +
        "&lang=" +
        lang +
        "&offer=" +
        id,
    );
    await tid(buyer, "product-price").waitFor();
    assert.equal(await number(buyer, "product-price"), price);
    assert.equal(await buyer.locator("input[name=buyer-offer]").count(), 2);
    assert.ok(await tid(buyer, "offer-radio-" + id).isChecked());
    assert.ok(!(await tid(buyer, "offer-radio-" + otherId).isChecked()));
    await capture(
      buyer,
      lang + "-" + country + "-shared-offer",
      "product-price",
    );
    for (let i = 1; i < qty; i++)
      await tid(buyer, "product-qty-increase").click();
    await tid(buyer, "add-to-cart-button").click();
    await tid(buyer, "add-to-cart-notice").waitFor();
    await tid(buyer, "nav-cart").click();
    await tid(buyer, "cart-line-" + id).waitFor();
    assert.equal(await number(buyer, "cart-total"), total);
    await tid(buyer, "cart-checkout-button").click();
    await tid(buyer, "fill-example").click();
    await tid(buyer, "quote-ready").waitFor();
    assert.equal(await number(buyer, "checkout-total"), total);
    await tid(buyer, "checkout-acceptTest").check();
    await tid(buyer, "place-order-button").click();
    await wait(buyer, seller, "reserved");
    assert.equal(await number(buyer, "server-total"), total);
    const held = await available(id);
    assert.equal(held, expected);
    assert.equal(await available(otherId), untouched);
    await capture(
      buyer,
      lang + "-" + country + "-shared-reserved",
      "server-order-id",
    );
    await tid(buyer, "server-cancel").click();
    await wait(buyer, seller, "cancelled");
    assert.equal(await available(id), stock);
    assert.equal(await available(otherId), untouched);
    return {
      product,
      seller,
      price,
      total,
      qty,
      stock,
      held,
      restored: stock,
      other: untouched,
    };
  };
  const pots = await reserve({
    product: "prd_006",
    id: aPot,
    seller: "demo-a",
    price: 2795,
    total: 5590,
    otherId: initialPot,
    expected: 3,
    lang: "fr",
    country: "BE",
    qty: 2,
  });
  const pairs = await reserve({
    product: "prd_001",
    id: bPack,
    seller: "demo-b",
    price: 145000,
    total: 145000,
    otherId: "demo-offer-pack-2",
    expected: 2,
    lang: "de",
    country: "DE",
    qty: 1,
  });
  pass(
    "Buyers in Belgium and Germany compare the matched offers, reserve two pots or one pair, then cancel. Only the selected warehouse changes and both counts are restored.",
  );
  return {
    sizes,
    publicBefore: originals.length,
    publicAfter: publicData.length,
    unchangedSkuCount: getSkuCount,
    pots,
    pairs,
  };
}
