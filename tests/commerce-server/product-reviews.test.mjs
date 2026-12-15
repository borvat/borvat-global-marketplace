import { test } from "node:test";
import assert from "node:assert/strict";
import { paymentHarness } from "./_payments-support.mjs";
import {
  writeReview,
  decideReview,
  publishedReviews,
} from "../../packages/commerce-server/product-reviews.mjs";
import { feedbackContent } from "../../packages/markets/reviews.mjs";
const note = {
  received: true,
  stars: 4,
  language: "fr",
  comment: "La finition est soignée et le format me convient.",
  offerId: "demo-offer-1",
};
async function dispatch(h, key = "review-test") {
  const order = await h.reservedOrder(key);
  h.store.simulatePayment(h.admin, order.id, {
    status: "succeeded",
    eventId: key,
    reference: "SIM" + key,
  });
  for (const step of ["pick", "pack", "ship"])
    await h.store.executePortion(h.seller, order.id, "seller-a", step);
  return h.store.order(h.guest, order.id);
}
test("a purchase review requires the buyer, the exact dispatched line and a separate receipt declaration", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const order = await h.reservedOrder("not-ready");
  assert.deepEqual(order.feedback.eligible, []);
  assert.throws(
    () => writeReview(s, h.guest, order.id, note),
    /FEEDBACK_NOT_AVAILABLE/,
  );
  const ready = await dispatch(h);
  assert.deepEqual(ready.feedback.eligible, [note.offerId]);
  assert.throws(
    () =>
      writeReview(s, h.guest, ready.id, {
        ...note,
        offerId: "demo-offer-alternative",
      }),
    /FEEDBACK_NOT_AVAILABLE/,
  );
  assert.throws(
    () => writeReview(s, h.guest, ready.id, { ...note, received: false }),
    /INVALID_FEEDBACK/,
  );
  assert.throws(
    () => writeReview(s, h.guest, ready.id, { ...note, offerId: "wrong" }),
    /NOT_FOUND/,
  );
  const path = "/api/commerce/orders/" + ready.id + "/feedback";
  const send = (cookie, body) => h.handler(h.request(path, { cookie, body }));
  assert.equal((await send(h.seller, note)).status, 403);
  assert.equal((await send(s.createSession().token, note)).status, 404);
  assert.equal((await send(h.admin, note)).status, 403);
  const result = await (
    await send(h.guest, {
      ...note,
      status: "published",
      title: "Other title",
      productId: "other",
    })
  ).json();
  assert.equal(result.productId, "prd_001");
  assert.equal(result.status, "pending");
  assert.equal(result.id, (await (await send(h.guest, note)).json()).id);
  assert.equal((await send(h.guest, { ...note, stars: 2 })).status, 409);
  assert.equal(s.admin(h.admin).moderation.pending, 1);
  assert.equal(s.order(h.seller, ready.id).feedback, undefined);
  assert.ok(
    !JSON.stringify(s.order(h.seller, ready.id)).includes(note.comment),
  );
  assert.deepEqual(publishedReviews(s.db, s.catalog()), {});
});
test("moderation publishes a minimal product projection and retains the original plus reason when removed", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const order = await dispatch(h);
  const entry = writeReview(s, h.guest, order.id, note);
  const mod = (cookie, status, decision) =>
    h.handler(
      h.request("/api/commerce/admin/feedback", {
        cookie,
        body: { id: entry.id, status, decision },
      }),
    );
  assert.equal((await mod(h.seller, "pending", "publish")).status, 403);
  assert.equal((await mod(h.admin, "pending", "publish")).status, 200);
  assert.equal((await mod(h.admin, "pending", "irrelevant")).status, 409);
  const catalog = async () =>
    await (
      await h.handler(h.request("/api/commerce/catalog", { method: "GET" }))
    ).json();
  const publicData = (await catalog()).reviews;
  assert.deepEqual(publicData, {
    prd_001: {
      count: 1,
      sum: 4,
      latest: [
        {
          stars: 4,
          language: "fr",
          comment: note.comment,
          submittedAt: entry.submittedAt,
        },
      ],
    },
  });
  assert.equal((await mod(h.admin, "published", "")).status, 409);
  assert.equal((await mod(h.admin, "published", "private")).status, 200);
  assert.deepEqual((await catalog()).reviews, {});
  const [saved] = s.order(h.guest, order.id).feedback.submitted;
  assert.equal(saved.reason, "private");
  assert.equal(saved.status, "removed");
  assert.equal(saved.comment, note.comment);
  assert.equal((await mod(h.admin, "removed", "publish")).status, 409);
  assert.equal(
    h.count("SELECT count(*) FROM audit WHERE action='feedback-decision'"),
    2,
  );
  assert.ok(!JSON.stringify(s.admin(h.admin).audit).includes(note.comment));
});
test("the public score includes all approved purchases and only the five most recent comments", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  for (let i = 1; i <= 7; i++) {
    const order = await dispatch(h, "feedback" + i);
    const review = writeReview(s, h.guest, order.id, {
      ...note,
      stars: i === 7 ? 1 : 4,
      comment: note.comment + " " + i,
    });
    decideReview(s, h.admin, { ...review, decision: "publish" });
    h.tick(1000);
  }
  const summary = publishedReviews(s.db, s.catalog()).prd_001;
  assert.equal(summary.count, 7);
  assert.equal(summary.sum, 25);
  assert.equal(summary.latest.length, 5);
  assert.ok(summary.latest[0].comment.endsWith(" 7"));
  assert.deepEqual(publishedReviews(s.db, []), {});
});
test("review input rejects unsupported scores, contact details, links and excessive text", () => {
  for (const bad of [
    { stars: 0 },
    { stars: 3.1 },
    { stars: 6 },
    { language: "xx" },
    { comment: " " },
    { comment: "a".repeat(501) },
    { comment: "My email is review@example.test" },
    { comment: "Please call 06 1234 5678" },
    { comment: "Visit https://example.test" },
  ])
    assert.equal(feedbackContent({ ...note, ...bad }), null);
  assert.equal(
    feedbackContent({ ...note, comment: "  Prachtige  blauwe kleur.  " })
      .comment,
    "Prachtige blauwe kleur.",
  );
});
test("Older review text that contains contact information is withheld from the public catalogue without destroying the original", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const order = await dispatch(h);
  const entry = writeReview(s, h.guest, order.id, note);
  const old = "Écrivez à nina＠example.test";
  s.db
    .prepare("UPDATE product_reviews SET comment=? WHERE id=?")
    .run(old, entry.id);
  assert.throws(
    () =>
      decideReview(s, h.admin, {
        id: entry.id,
        status: "pending",
        decision: "publish",
      }),
    /INVALID_FEEDBACK/,
  );
  s.db
    .prepare("UPDATE product_reviews SET status='published' WHERE id=?")
    .run(entry.id);
  const view = publishedReviews(s.db, s.catalog());
  assert.equal(view.prd_001.count, 1);
  assert.deepEqual(view.prd_001.latest, []);
  assert.ok(!JSON.stringify(view).includes(old));
  assert.equal(s.order(h.guest, order.id).feedback.submitted[0].comment, old);
  assert.equal(
    decideReview(s, h.admin, {
      id: entry.id,
      status: "published",
      decision: "private",
    }).status,
    "removed",
  );
  assert.deepEqual(publishedReviews(s.db, s.catalog()), {});
});
