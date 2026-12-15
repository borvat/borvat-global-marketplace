import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { demoProduct } from "../../packages/markets/demo-product.mjs";
import {
  applications,
  changeApplication,
} from "../../packages/commerce-server/seller-applications.mjs";

function harness(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "borvat-applications-")));
  writeFileSync(join(dir, ".borvat-synthetic-only"), "");
  function open() {
    return new CommerceStore({
      path: join(dir, "test.sqlite"),
      receivers: { "test-c": { supportsOffer: () => true } },
    });
  }
  let store = open();
  t.after(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  store.bootstrap({
    products: [demoProduct("prd_015")],
    sellers: [
      { id: "c", company: "test-c", name: "Test C", invitation: true },
      { id: "d", company: "test-d", name: "Test D", invitation: true },
      { id: "a", company: "test-a", name: "Existing A" },
    ],
    users: [
      { id: "review", role: "admin" },
      { id: "coowner", role: "admin", seller: "c" },
      { id: "candidate", role: "seller", seller: "c" },
      { id: "second", role: "seller", seller: "d" },
      { id: "existing", role: "seller", seller: "a" },
    ].map((u) => ({
      ...u,
      email: u.id + "@example.test",
      password: randomUUID(),
    })),
    offers: [
      {
        id: "listing",
        product: "prd_015",
        sku: "phones",
        seller: "c",
        price: 6850,
        pack: 1,
        info: { title: "Test", variant: "Standard" },
      },
    ],
  });
  const users = Object.fromEntries(
    ["candidate", "review", "coowner", "second", "existing"].map((id) => [
      id,
      store.createSession(id).token,
    ]),
  );
  return {
    get db() {
      return store;
    },
    restart() {
      store.close();
      store = open();
    },
    ...users,
  };
}
const submit = {
  version: 0,
  country: "BE",
  support: "fr",
  terms: true,
  returns: true,
};
const accept = { version: 1, seller: "c", decision: "accept", checked: true };

test("invitation, revision, admission and offer publication are separate durable decisions", (t) => {
  const h = harness(t);
  const { candidate, review } = h;
  assert.equal(h.db.operatorOffers(candidate)[0].state, "draft");
  assert.equal(h.db.catalog().length, 0);
  assert.throws(
    () => h.db.approve(review, "c", "approved"),
    /APPLICATION_REQUIRED/,
  );
  assert.throws(
    () => h.db.submitOffer(candidate, "listing", 1),
    /SELLER_SUSPENDED/,
  );
  changeApplication(h.db, candidate, submit);
  const fix = changeApplication(
    h.db,
    review,
    { version: 1, seller: "c", decision: "revise", reason: "support" },
    true,
  );
  assert.equal(fix.state, "changes");
  h.restart();
  assert.equal(applications(h.db, candidate)[0].reason, "support");
  changeApplication(h.db, candidate, { ...submit, version: 2, support: "nl" });
  assert.throws(
    () => changeApplication(h.db, review, accept, true),
    /STALE_APPLICATION/,
  );
  assert.equal(h.db.catalog().length, 0);
  const decision = changeApplication(
    h.db,
    review,
    { ...accept, version: 3 },
    true,
  );
  assert.equal(decision.state, "accepted");
  assert.throws(
    () => changeApplication(h.db, review, { ...accept, version: 3 }, true),
    /STALE_APPLICATION/,
  );
  assert.equal(h.db.catalog().length, 0);
  h.db.submitOffer(candidate, "listing", 1);
  assert.equal(h.db.catalog().length, 0);
  h.db.reviewOffer(review, "listing", 2, "publish");
  assert.equal(h.db.catalog()[0].price, 6850);
  h.db.approve(review, "c", "suspended");
  assert.equal(h.db.catalog().length, 0);
  const [own] = applications(h.db, candidate);
  assert.equal(own.shopState, "suspended");
  assert.deepEqual(
    own.recent.map((x) => x.state),
    ["accepted", "submitted", "changes", "submitted"],
  );
  assert.deepEqual(
    own.recent.map((x) => x.support),
    ["nl", "nl", "fr", "fr"],
  );
  assert.equal(
    h.db.admin(review).audit.filter((x) => x.action === "application-accepted")
      .length,
    1,
  );
});

test("the same company cannot decide and an independent operator sees the submitted revision", (t) => {
  const { db, review, candidate, second, existing, coowner } = harness(t);
  changeApplication(db, candidate, submit);
  assert.equal(applications(db, second).length, 1);
  assert.equal(applications(db, second)[0].state, "invited");
  assert.deepEqual(applications(db, existing), []);
  assert.equal(
    applications(db, coowner).find((x) => x.seller === "c").mayReview,
    false,
  );
  assert.equal(
    applications(db, review).find((x) => x.seller === "c").mayReview,
    true,
  );
  assert.throws(
    () => changeApplication(db, coowner, accept, true),
    /INDEPENDENT_REVIEW_REQUIRED/,
  );
  assert.throws(
    () => changeApplication(db, candidate, accept, true),
    /FORBIDDEN/,
  );
  assert.throws(
    () => changeApplication(db, candidate, { ...submit, version: 1 }),
    /INVALID_TRANSITION/,
  );
  assert.equal(applications(db, candidate)[0].recent.length, 1);
});

test("only complete test declarations and an explicit checked decision are recorded", (t) => {
  const { db, candidate, review } = harness(t);
  for (const extra of [
    { country: "UK" },
    { returns: false },
    { terms: false },
    { seller: "d" },
    { support: "" },
    { documents: ["unknown"] },
  ])
    assert.throws(
      () => changeApplication(db, candidate, { ...submit, ...extra }),
      /INVALID_APPLICATION/,
    );
  assert.equal(applications(db, candidate)[0].version, 0);
  changeApplication(db, candidate, submit);
  for (const extra of [
    { checked: false },
    { decision: "revise" },
    { reason: "unknown" },
    { approvedAt: 44 },
  ])
    assert.throws(
      () => changeApplication(db, review, { ...accept, ...extra }, true),
      /INVALID_APPLICATION/,
    );
  assert.equal(applications(db, candidate)[0].version, 1);
  assert.equal(db.catalog().length, 0);
});
