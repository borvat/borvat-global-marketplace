import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { orderWindow } from "../../packages/commerce-server/order-feed.mjs";
import {
  withdraw,
  captureNotice,
  seeWithdrawal,
} from "../../packages/commerce-server/withdrawal.mjs";
import { renderNotice } from "../../packages/commerce-server/withdrawal-mail.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { recallProduct } from "../../packages/commerce-server/product-safety.mjs";
import { testCapture } from "../../packages/commerce-server/refunds.mjs";
import { checkout, ORIGIN } from "./_payments-support.mjs";
import { start } from "./_lab-support.mjs";
const sellerId = "seller-a",
  other = "seller-b";
const a1 = { offerId: "a1", units: 2 },
  a2 = { offerId: "a2", units: 3 };
const input = { sellerId, revision: 0, items: [a2, a1], language: "fr" };
const parseMail = (message) =>
  JSON.parse(
    execFileSync(
      "python3",
      [
        "-B",
        "-c",
        `
from email import policy
from email.parser import BytesParser
import json,sys
r=BytesParser(policy=policy.default).parsebytes(sys.stdin.buffer.read())
assert not r.defects and r.get_content_type()=="multipart/alternative" and len(r.get_payload())==2
assert all(len(x)<=78 for x in r.as_bytes(policy=policy.SMTP).splitlines())
print(json.dumps(dict(subject=r["Subject"],locale=r["Content-Language"],sender=r["From"],recipient=r["To"],mid=r["Message-ID"],
                     text=r.get_body(preferencelist=("plain",)).get_content(),html=r.get_body(preferencelist=("html",)).get_content())))
`,
      ],
      { input: message, encoding: "utf8" },
    ),
  );
async function fixture(t, mixed = false, paid = true) {
  const h = start(t);
  const { s, a, b, buyer, provider, admin } = h;
  if (mixed) s.checkoutPolicy = "combined";
  const quote = await s.quote(buyer, {
    country: "NL",
    lines: [
      { offerId: "a1", quantity: 2 },
      { offerId: "a2", quantity: 2 },
      ...(mixed ? [{ offerId: "b2", quantity: 1 }] : []),
    ],
  });
  const { id } = s.place(buyer, {
    checkout,
    idempotencyKey: "buyer-right",
    quoteId: quote.id,
  });
  await s.reserveOrder(buyer, id);
  const pay = () => testCapture(s, admin, id, provider);
  if (paid) await pay();
  const part = (user = buyer, shop = sellerId) =>
    s.order(user, id).portions.find((x) => x.sellerId === shop);
  const read = (n, db = s) => captureNotice(db, buyer, id, { id: n.id });
  const send = (data = input) => withdraw(s, buyer, id, data);
  const step = (op, data = {}) => s.executePortion(a, id, sellerId, op, data);
  const inbox = (user) =>
    orderWindow(s, user, { queue: "withdrawals" }).orderPage.total;
  const post = async (user, path, data, secure = false) => {
    const origin = secure ? "https://example.invalid" : ORIGIN;
    const r = await createCommerceHandler({ store: s, origin })(
      new Request(origin + "/api/commerce/orders/" + id + "/" + path, {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          cookie: (secure ? "__Host-" : "") + "borvat-test=" + user,
        },
        body: JSON.stringify(data),
      }),
    );
    return { status: r.status, data: await r.json() };
  };
  return {
    ...h,
    id,
    pay,
    part,
    step,
    captured: read,
    send,
    inbox,
    post,
    count: () =>
      s.db.prepare("SELECT count(*) AS n FROM channel_commands").get().n,
  };
}

test("a buyer can withdraw several lines immediately and retain the same local message after a lost response, acknowledgement and service restart", async (t) => {
  const { s, id, admin, a, buyer, part, send, captured, count, inbox, read } =
    await fixture(t);
  const before = count(),
    stock = await read();
  assert.deepEqual(
    part()
      .withdrawals.remaining.map((x) => x.units)
      .sort(),
    [2, 4],
  );
  assert.equal(inbox(admin), 0);
  const posted = send();
  assert.equal(posted.revision, 1);
  assert.deepEqual(posted.items, [a1, a2]);
  assert.ok(Number.isFinite(Date.parse(posted.receivedAt)));
  assert.deepEqual(send({ ...input, items: [a1, a2] }), posted);
  assert.equal(inbox(admin), 1);
  assert.equal(inbox(a), 1);
  assert.equal(inbox(buyer), 1);
  assert.equal(part(a).withdrawals.entries[0].sha256, undefined);
  assert.equal(part().returnNotice, undefined);
  assert.equal(part().state, "reserved");
  assert.deepEqual(part().withdrawals.remaining, [{ offerId: "a2", units: 1 }]);
  const saved = captured(posted);
  assert.equal(
    saved.sha256,
    createHash("sha256").update(saved.message).digest("hex"),
  );
  const parsed = parseMail(saved.message);
  assert.equal(parsed.subject, "Confirmation de rétractation");
  assert.equal(parsed.locale, "fr-NL");
  assert.match(parsed.text, /pot-single · 2/);
  assert.match(parsed.text, /pot-pack · 3/);
  assert.ok(
    parsed.text.includes(posted.receivedAt) && parsed.text.includes(id),
  );
  assert.ok(parsed.mid.includes(posted.id));
  for (const p of [
    checkout.email,
    checkout.lastName,
    checkout.street,
    checkout.phone,
    checkout.postalCode,
  ].filter(Boolean)) {
    assert.ok(!parsed.text.includes(p));
    assert.ok(!parsed.html.includes(p));
  }
  const ack = seeWithdrawal(s, a, id, { id: posted.id });
  assert.equal(ack.seenBy, "seller");
  assert.equal(ack.receivedAt, posted.receivedAt);
  assert.deepEqual(seeWithdrawal(s, admin, id, { id: posted.id }), ack);
  assert.equal(inbox(a), 0);
  assert.equal(inbox(buyer), 1);
  assert.equal(send().id, posted.id);
  assert.deepEqual(captured(posted), saved);
  const restarted = new CommerceStore({
    path: s.db.prepare("PRAGMA database_list").get().file,
    receivers: s.receivers,
    testMailbox: {
      capture: "local-only",
      label: () => "Changed product title",
    },
  });
  try {
    assert.deepEqual(captured(posted, restarted), saved);
    assert.equal(withdraw(restarted, buyer, id, input).id, posted.id);
    assert.throws(
      () => withdraw(restarted, buyer, id, { ...input, items: [a1] }),
      /WITHDRAWAL_CHANGED/,
    );
    const final = withdraw(restarted, buyer, id, {
      sellerId,
      revision: 1,
      items: [{ offerId: "a2", units: 1 }],
    });
    assert.equal(final.language, "nl");
    assert.equal(final.revision, 2);
    assert.deepEqual(part().withdrawals.remaining, []);
    assert.equal(inbox(a), 1);
    assert.deepEqual(captured(posted), saved);
  } finally {
    restarted.close();
  }
  assert.equal(count(), before);
  assert.deepEqual(await read(), stock);
  assert.equal(
    s.db
      .prepare(
        "SELECT count(*) AS n FROM audit WHERE action='withdrawal-received'",
      )
      .get().n,
    2,
  );
  assert.equal(
    s.db.prepare("SELECT count(*) AS n FROM withdrawal_acknowledgements").get()
      .n,
    1,
  );
});

test("the buyer can submit the notice while logistics and payment follow-up are pending, independently of a suspended shop", async (t) => {
  const { s, id, admin, buyer, a, part, step, send, captured, count, read } =
    await fixture(t);
  for (const op of ["pick", "pack", "ship", "invoice", "receipt"])
    await step(op);
  s.requestReturn(buyer, id, "a2", 1);
  await step("return", { quantity: 1, lineId: "pot-pack" });
  assert.equal(part(a).inspection, "quarantine");
  const timestamp = part().returnNotice.requestedAt;
  const state = part().state,
    n = count(),
    stock = await read();
  s.approve(admin, sellerId, "suspended");
  recallProduct(s, admin, { productId: "pot", reason: "safety" });
  const reply = send({ ...input, items: [a1, { offerId: "a2", units: 4 }] });
  assert.deepEqual(part().withdrawals.remaining, []);
  assert.throws(
    () => seeWithdrawal(s, a, id, { id: reply.id }),
    /FORBIDDEN|SELLER_SUSPENDED/,
  );
  const checked = seeWithdrawal(s, admin, id, { id: reply.id });
  assert.equal(checked.seenBy, "admin");
  assert.equal(part().state, state);
  assert.equal(part().returnNotice.requestedAt, timestamp);
  assert.equal(part().returnNotice.seenAt, undefined);
  assert.equal(part().withdrawals.entries[0].seenAt, checked.seenAt);
  assert.equal(captured(reply).sha256, reply.sha256);
  assert.equal(count(), n);
  assert.deepEqual(await read(), stock);
});
test("only the owner can post or keep the receipt, one merchant can only acknowledge its own order lines", async (t) => {
  const { id, s, admin, a, b, buyer, part, inbox, post, count } = await fixture(
    t,
    true,
  );
  const guest = s.createSession().token;
  const before = count();
  assert.equal((await post(guest, "withdraw", input)).status, 404);
  for (const actor of [a, b, admin]) {
    assert.equal((await post(actor, "withdraw", input)).status, 403);
  }
  assert.equal((await post(buyer, "withdraw", input, true)).status, 404);
  const wrong = await post(buyer, "withdraw", {
    ...input,
    items: [a1, { offerId: "b2", units: 1 }],
  });
  assert.equal(wrong.status, 422);
  const { data, status } = await post(buyer, "withdraw", input);
  assert.equal(status, 200);
  assert.deepEqual(data.items, [a1, a2]);
  const ticket = { id: data.id };
  for (const actor of [a, b, admin])
    assert.equal((await post(actor, "withdrawal-receipt", ticket)).status, 403);
  assert.equal((await post(guest, "withdrawal-receipt", ticket)).status, 404);
  assert.equal(
    (await post(buyer, "withdrawal-receipt", ticket, true)).status,
    404,
  );
  assert.equal((await post(buyer, "withdrawal-receipt", ticket)).status, 200);
  assert.equal((await post(buyer, "withdrawal-seen", ticket)).status, 403);
  assert.equal((await post(b, "withdrawal-seen", ticket)).status, 404);
  assert.equal(inbox(a), 1);
  assert.equal(inbox(b), 0);
  assert.equal(inbox(guest), 0);
  assert.equal(part(b, other).withdrawals, undefined);
  const right = await post(buyer, "withdraw", {
    sellerId: other,
    revision: 0,
    items: [{ offerId: "b2", units: 2 }],
  });
  assert.equal(right.status, 200);
  assert.equal(inbox(b), 1);
  assert.equal(inbox(admin), 1);
  assert.ok(!JSON.stringify(s.order(a, id)).includes(right.data.id));
  assert.ok(!JSON.stringify(s.order(b, id)).includes(data.id));
  assert.equal(
    (await post(a, "withdrawal-seen", ticket)).data.seenBy,
    "seller",
  );
  assert.equal(inbox(a), 0);
  assert.equal(inbox(admin), 1);
  assert.equal(
    (await post(admin, "withdrawal-seen", { id: right.data.id })).status,
    200,
  );
  assert.equal(inbox(b), 0);
  assert.equal(inbox(admin), 0);
  assert.equal(inbox(buyer), 1);
  assert.equal(count(), before);
});
test("a guest can declare withdrawal of all bought items from seller A without changing seller B or starting a refund", async (t) => {
  const { id, s, a, b, buyer, part, inbox, post, count, read } =
    await fixture(t, true);
  const aBefore = part();
  const bBefore = part(b, other);
  const orderBefore = s.order(buyer, id);
  const stockBefore = await read();
  const commandsBefore = count();
  const request = {
    sellerId,
    revision: aBefore.withdrawals.revision,
    items: aBefore.withdrawals.remaining,
    language: "nl",
  };
  assert.deepEqual(request.items, [a1, { ...a2, units: 4 }]);
  const first = await post(buyer, "withdraw", request);
  assert.equal(first.status, 200);
  assert.deepEqual(await post(buyer, "withdraw", request), first);
  assert.deepEqual(part().withdrawals.remaining, []);
  assert.equal(inbox(a), 1);
  assert.equal(inbox(b), 0);
  assert.deepEqual(part(b, other), bBefore);
  assert.deepEqual(s.order(buyer, id).payment, orderBefore.payment);
  assert.equal(part().state, aBefore.state);
  assert.equal(part().returnNotice, aBefore.returnNotice);
  assert.equal(count(), commandsBefore);
  assert.deepEqual(await read(), stockBefore);
  const receipt = await post(buyer, "withdrawal-receipt", { id: first.data.id });
  assert.equal(receipt.status, 200);
  const mail = parseMail(receipt.data.message);
  assert.ok(mail.text.includes(first.data.receivedAt));
  assert.ok(mail.text.includes(id));
  // Check the rendered seller and exact item rows, not a two-character
  // substring that can also occur in a random confirmation or order UUID.
  assert.match(mail.text, /^Verkoper  Demo a\r?$/m);
  assert.match(mail.html, /<bdi>Demo a<\/bdi>/);
  assert.doesNotMatch(mail.text + mail.html, /\b(?:Demo b|seller-b)\b/i);
  const items = [
    ["pot-single", "2"],
    ["pot-pack", "4"],
  ];
  const plainRows = mail.text.split(/\r?\n/u)
    .filter((line) => line.startsWith("Test pot · "))
    .map((line) => line.split(" · ").slice(-2));
  const htmlRows = [...mail.html.matchAll(/<small dir="ltr">([^<]+)<\/small><\/td><td[^>]*>(\d+)<\/td>/gu)]
    .map(([, sku, units]) => [sku, units]);
  assert.deepEqual(plainRows, items);
  assert.deepEqual(htmlRows, items);
});

test("unsupported, unpaid, unauthorised quantity and conflicting submissions fail without a partial record", async (t) => {
  const { s, buyer, send, pay, id, part, inbox } = await fixture(
    t,
    false,
    false,
  );
  assert.equal(part().withdrawals, undefined);
  assert.throws(() => send(), /WITHDRAWAL_NOT_OPEN/);
  await pay();
  const old = new CommerceStore({
    path: s.db.prepare("PRAGMA database_list").get().file,
    receivers: s.receivers,
  });
  try {
    assert.equal(old.order(buyer, id).portions[0].withdrawals, undefined);
    assert.throws(() => withdraw(old, buyer, id, input), /NOT_FOUND/);
    assert.throws(
      () => orderWindow(old, buyer, { queue: "withdrawals" }),
      /INVALID_ORDER_FILTER/,
    );
  } finally {
    old.close();
  }
  for (const delta of [
    { items: [] },
    { items: [a1, a1] },
    { items: [a1, { ...a2, units: 5 }] },
    { items: [a1, { ...a2, units: 1.5 }] },
    { items: [{ ...a1, quantity: 1 }] },
    { items: [{ ...a1, units: 0 }] },
    { items: [{ ...a2, units: "2" }] },
    { revision: 1.1 },
    { revision: -1 },
    { revision: "0" },
    { language: "be" },
    { email: "other@example.test" },
    { receivedAt: 0 },
    { totalCents: 0 },
    { items: [{ offerId: "unknown", units: 1 }] },
  ])
    assert.throws(() => send({ ...input, ...delta }), /INVALID_WITHDRAWAL/);
  assert.throws(() => send({ ...input, revision: 1 }), /WITHDRAWAL_CHANGED/);
  assert.equal(inbox(buyer), 0);
  const saved = send();
  assert.throws(() => send({ ...input, language: "en" }), /WITHDRAWAL_CHANGED/);
  assert.throws(
    () => send({ ...input, items: [{ ...a2, units: 2 }], revision: 1 }),
    /INVALID_WITHDRAWAL/,
  );
  assert.equal(part().withdrawals.entries.length, 1);
  assert.equal(part().withdrawals.entries[0].id, saved.id);
});
test("receipt creation and confirmation are atomic and a damaged local copy must never be downloaded", async (t) => {
  const { s, send, part, captured, count } = await fixture(t);
  const n = count(),
    audit = s.audit;
  s.audit = () => {
    throw Error("unavailable");
  };
  assert.throws(() => send(), /unavailable/);
  s.audit = audit;
  assert.equal(part().withdrawals.entries.length, 0);
  assert.equal(
    s.db.prepare("SELECT count(*) AS n FROM withdrawals").get().n,
    0,
  );
  const original = send();
  s.db
    .prepare("UPDATE withdrawals SET message=? WHERE id=?")
    .run("truncated", original.id);
  assert.throws(() => captured(original), /WITHDRAWAL_RECEIPT_UNAVAILABLE/);
  assert.equal(send().id, original.id);
  assert.equal(part().withdrawals.entries.length, 1);
  assert.equal(count(), n);
});
test("the same postal fixture renders the four markets, both Belgian languages and two optional languages without external content", () => {
  for (const [country, language, phrase] of [
    ["NL", "nl", "Je herroeping is ontvangen"],
    ["BE", "nl", "Je herroeping is ontvangen"],
    ["BE", "fr", "votre rétractation"],
    ["DE", "de", "Dein Widerruf ist eingegangen"],
    ["FR", "fr", "votre rétractation"],
    ["FR", "en", "We received your withdrawal"],
    ["NL", "ar", "استلمنا إشعار"],
  ]) {
    const message = renderNotice({
      id: "01c82a7f-1b40-48ea-91ae-e9127a8e7505",
      country,
      language,
      orderId: "order-test-123",
      receivedAt: Date.parse("2026-03-29T01:07:12Z"),
      shop: "Shop B",
      items: [
        {
          skuId: "M-size",
          units: 2,
          title: "Deux <pots> & Kübel",
          variant: "bleu",
        },
      ],
    });
    assert.doesNotMatch(message, /[^\x00-\x7f]/);
    assert.ok(message.split("\r\n").every((x) => x.length <= 78));
    const mail = parseMail(message);
    assert.equal(mail.locale, language + "-" + country);
    assert.ok(mail.text.includes(phrase) && mail.html.includes(phrase));
    assert.ok(mail.text.includes("2026-03-29T01:07:12.000Z"));
    assert.match(mail.html, /Deux &lt;pots&gt; &amp; Kübel/);
    assert.doesNotMatch(mail.html, /href=|src=|<script|<form|<img|<pots>/i);
    assert.ok(
      mail.html.includes(language === "ar" ? 'dir="rtl"' : 'dir="ltr"'),
    );
  }
});
