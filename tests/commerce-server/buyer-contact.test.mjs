import { test } from "node:test";
import assert from "node:assert/strict";
import { backup } from "node:sqlite";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { cart, checkout, paymentHarness } from "./_payments-support.mjs";
import {
  CommerceStore,
  canonical,
  hash,
} from "../../packages/commerce-server/store.mjs";

const details = {
  ...checkout,
  email: "review.mailbox+sim@masked.example.test",
  phone: "0619273648",
};
const input = async (h, key) => ({
  quoteId: (await h.store.quote(h.guest, cart)).id,
  checkout: details,
  idempotencyKey: key,
});
const clean = (v) => {
  const serialized = JSON.stringify(v);
  for (const field of [
    details.email,
    details.phone,
    "buyerContact",
    "ciphertext",
    "ivBase64",
    "gcmTag",
  ])
    assert.ok(!serialized.includes(field));
};
const dbOrder = (s, id) =>
  s.db.prepare("SELECT * FROM orders WHERE id=?").get(id);

test("New contacts are absent from SQLite plaintext and every staff projection, but the verified buyer can reopen a private backup", async (t) => {
  const h = paymentHarness(t);
  const s = h.store;
  const order = await input(h, "protected-first");
  const current = s.place(h.guest, order);
  assert.deepEqual(current.checkout, details);
  const { id } = current;
  const row = dbOrder(s, id);
  assert.ok(!row.body.includes(details.email));
  assert.ok(!row.body.includes(details.phone));
  const body = JSON.parse(row.body);
  assert.equal(body.buyerContact.scheme, "guest-contact-v1");
  assert.equal(body.checkout.email, undefined);
  assert.equal(body.checkout.phone, undefined);
  assert.notEqual(
    row.body_hash,
    hash(canonical({ quoteId: order.quoteId, checkout: details })),
  );
  assert.deepEqual(s.place(h.guest, order), current);
  assert.throws(
    () =>
      s.place(h.guest, {
        ...order,
        checkout: { ...details, email: "other@masked.example.test" },
      }),
    /IDEMPOTENCY_CONFLICT/,
  );
  await s.reserveOrder(h.guest, id);
  for (const actor of [h.seller, h.admin]) {
    const visible = s.order(actor, id);
    clean(visible);
    assert.equal(visible.checkout.street, details.street);
    assert.equal(visible.checkout.email, undefined);
    assert.equal(visible.checkout.phone, undefined);
    for (const path of ["orders", "orders/" + id]) {
      const result = await h.handler(
        h.request("/api/commerce/" + path, { method: "GET", cookie: actor }),
      );
      assert.equal(result.status, 200);
      clean(await result.json());
    }
  }
  clean(s.admin(h.admin));
  const dir = mkdtempSync(join(tmpdir(), "borvat-test-contact-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, ".borvat-synthetic-only"), "");
  const path = join(dir, "orders.sqlite");
  await backup(s.db, path);
  const stored = readFileSync(path);
  for (const text of [details.email, details.phone, h.guest])
    assert.ok(!stored.includes(Buffer.from(text)));
  const copy = new CommerceStore({ path, receivers: s.receivers, now: s.now });
  try {
    assert.deepEqual(copy.order(h.guest, id).checkout, details);
    clean(copy.order(h.seller, id));
    assert.throws(
      () => copy.order(copy.createSession().token, id),
      /NOT_FOUND/,
    );
    copy.logout(h.guest);
    assert.throws(() => copy.order(h.guest, id), /AUTH_REQUIRED/);
  } finally {
    copy.db.close();
  }
});

test("Even identical contacts have different envelopes. Alteration or cross-order substitution discloses nothing", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const first = s.place(h.guest, await input(h, "protected-one")),
    second = s.place(h.guest, await input(h, "protected-two"));
  const body = JSON.parse(dbOrder(s, first.id).body);
  const alternate = JSON.parse(dbOrder(s, second.id).body);
  assert.notDeepEqual(body.buyerContact, alternate.buyerContact);
  const original = body.buyerContact;
  for (const value of [
    alternate.buyerContact,
    { ...original, ciphertext: original.ciphertext + "A" },
    { scheme: "guest-contact-v2" },
    null,
  ]) {
    s.db
      .prepare("UPDATE orders SET body=? WHERE id=?")
      .run(canonical({ ...body, buyerContact: value }), first.id);
    const res = await h.handler(
      h.request("/api/commerce/orders/" + first.id, {
        method: "GET",
        cookie: h.guest,
      }),
    );
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: "CONTACT_UNAVAILABLE" });
    clean(s.order(h.seller, first.id));
  }
  assert.deepEqual(s.order(h.guest, second.id).checkout, details);
});

test("A legacy synthetic order retains its original buyer receipt and replay, while staff still see delivery fields alone", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const order = await input(h, "legacy-replay");
  const { id } = s.place(h.guest, order);
  const body = JSON.parse(dbOrder(s, id).body);
  delete body.buyerContact;
  body.checkout = details;
  s.db
    .prepare("UPDATE orders SET body=?,body_hash=? WHERE id=?")
    .run(
      canonical(body),
      hash(canonical({ quoteId: order.quoteId, checkout: details })),
      id,
    );
  assert.deepEqual(s.place(h.guest, order).checkout, details);
  clean(s.order(h.seller, id));
  clean(s.order(h.admin, id));
  const retained = dbOrder(s, id).body;
  assert.equal(retained, canonical(body));
  // Old test records could put contact details inside an address line.
  body.checkout.street = "Voorbeeldstraat · " + details.email;
  s.db.prepare("UPDATE orders SET body=? WHERE id=?").run(canonical(body), id);
  for (const actor of [h.seller, h.admin]) {
    clean(s.order(actor, id));
    assert.deepEqual(s.order(actor, id).checkout, { addressWithheld: true });
  }
  assert.equal(s.order(h.guest, id).checkout.street, body.checkout.street);
  assert.equal(dbOrder(s, id).body, canonical(body));
});

test("Delivery notes cannot be used to pass email or phone details to a shop", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const order = await input(h, "contact-denied");
  for (const address of [
    { street: details.email },
    { street: "Vraag via mail＠voorbeeld.test" },
    { street: "Testweg 06 1927 3648" },
    { city: "name [at] mail [dot] test" },
    { city: "naam (at) web.nl" },
  ]) {
    assert.throws(
      () =>
        s.place(h.guest, { ...order, checkout: { ...details, ...address } }),
      /INVALID_ADDRESS/,
    );
  }
  assert.equal(s.list(h.admin).length, 0);
  assert.equal(
    s.place(h.guest, {
      ...order,
      checkout: { ...details, street: "Straße des 17. Juni" },
    }).checkout.street,
    "Straße des 17. Juni",
  );
  const second = await input(h, "protected-plein");
  assert.equal(
    s.place(h.guest, {
      ...second,
      checkout: { ...details, street: "Plein 1940-1945" },
    }).checkout.street,
    "Plein 1940-1945",
  );
});

import { feedbackContent } from "../../packages/markets/reviews.mjs";
import { caseMessage } from "../../packages/markets/support.mjs";
test("Order messages and public reviews reject visible and disguised contact requests across scripts", () => {
  for (const body of [
    "Schrijf aan hans＠example.test",
    "nina [at] mail [dot] test",
    "lies at voorbeeld punt nl",
    "Mein Name ０６１２３４５６７８",
    "Écrivez à lea arobase exemple point fr",
    "تواصل معي على ٠٦ ١٢ ٣٤ ٥٦ ٧٨",
    "Find me ht\u200btps://example.test",
    "Contact info[\u200bat]example.test",
    "Contactez-moi via ma-boutique.fr/service",
    "Meer uitleg via mijnwinkel.nl",
    "Hier schreiben vorname%40anbieter.de",
    "Contact me through t.me/sample",
    "Anfrage über wa.me/xyz senden",
    "Zie info&#64;voorbeeld.test",
  ]) {
    assert.equal(caseMessage(body), null);
    assert.equal(
      feedbackContent({
        stars: 4,
        comment: body,
        language: "fr",
        received: true,
      }),
      null,
    );
  }
  for (const body of [
    "Kijk even op de doos bij de post.",
    "My order arrived at the house today.",
    "المقاس يلي وصلني غير المطلوب.",
  ])
    assert.equal(caseMessage(body), body);
});
