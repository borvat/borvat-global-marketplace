import assert from "node:assert/strict";
import test from "node:test";
import { backup } from "node:sqlite";
import { join, dirname } from "node:path";
import { sample } from "./_settlement-support.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { installReturnScans } from "../../packages/commerce-server/test-return-scans.mjs";
import { sellerOverview } from "../../packages/commerce-server/seller-settlement.mjs";
import { withdraw } from "../../packages/commerce-server/withdrawal.mjs";

function connection(
  t,
  s,
  path = s.db.prepare("PRAGMA database_list").get().file,
) {
  const reader = new CommerceStore({
    path,
    receivers: s.receivers,
    now: s.now,
    checkoutPolicy: s.checkoutPolicy,
    testFees: s.testFees,
    testMailbox: s.testMailbox,
  });
  t.after(() => reader.close());
  return reader;
}
function enable({ s, id, sellerId, admin }) {
  const scans = installReturnScans(s);
  s.testReturnScans = scans;
  return (round = 1) => scans.scan(admin, id, { sellerId, round });
}
async function delivered(t) {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.move();
  return f;
}

test("A return in transit survives other workers, a restart without the scan writer and a restored SQLite snapshot", async (t) => {
  const f = await delivered(t);
  const { s, a, id, buyer } = f;
  const earlier = connection(t, s);
  const handIn = enable(f);
  f.register(1);
  const result = handIn();
  const file = join(
    dirname(s.db.prepare("PRAGMA database_list").get().file),
    "return-backup.db",
  );
  await backup(s.db, file);
  f.set("2026-12-20T11:00Z");
  const expected = f.read();
  assert.equal(expected.heldCents, 501);
  assert.equal(expected.claims[0].status, "transit");
  for (const other of [earlier, connection(t, s), connection(t, s, file)]) {
    assert.equal(other.testReturnScans, undefined);
    const report = sellerOverview(other, a).summary;
    assert.equal(report.heldCents, 501);
    assert.deepEqual(report, expected);
    assert.deepEqual(other.order(buyer, id).portions[0].testReturnScan, result);
    assert.equal(other.testReturnScans, undefined);
  }
});

for (const verb of [
  "UPDATE test_return_scans SET scanned=scanned+1",
  "DELETE FROM test_return_scans",
  "INSERT OR REPLACE INTO test_return_scans SELECT * FROM test_return_scans",
]) {
  test(
    "A captured observation is immutable under " + verb.split(" ")[0],
    async (t) => {
      const f = await delivered(t);
      const handIn = enable(f);
      f.register();
      const initial = handIn();
      assert.throws(() => f.s.db.exec(verb), /RETURN_SCAN_IMMUTABLE/);
      assert.deepEqual(handIn(), initial);
      assert.equal(
        f.s.db
          .prepare(
            "SELECT count(*) AS n FROM audit WHERE action='test-return-scan'",
          )
          .get().n,
        1,
      );
    },
  );
}

test("Earlier notice protects funds but cannot stand in for shipping or customer possession", async (t) => {
  const f = await sample(t);
  const handIn = enable(f);
  f.register();
  assert.equal(f.read().heldCents, 501);
  assert.throws(() => handIn(), /RETURN_POSSESSION_REQUIRED/);
  assert.equal(f.read().claims[0].status, "open");
});
test("A parcel waiting for collection is insufficient. Collection unlocks the observation", async (t) => {
  const f = await sample(t);
  const handIn = enable(f);
  await f.ship();
  await f.book();
  f.move(0, ["collected", "transit", "out", "pickup"]);
  f.register();
  assert.throws(() => handIn(), /RETURN_POSSESSION_REQUIRED/);
  f.move(0, ["delivered"]);
  assert.equal(handIn().at, f.s.now());
  assert.equal(f.read().claims[0].status, "transit");
});
test("One of three two-packs cannot support a hand-in of three units until the remaining parcel arrives", async (t) => {
  const f = await sample(t, 3);
  const handIn = enable(f);
  for (const parcel of [1, 2]) await f.ship({ parcel, parcels: 2 });
  await f.book();
  f.move(1);
  f.register(3);
  assert.throws(() => handIn(), /RETURN_POSSESSION_REQUIRED/);
  f.move(0);
  handIn();
  assert.equal(f.read().heldCents, 1502);
});
test("Reused units remain attributed to earlier rounds when accounting for physical possession", async (t) => {
  const f = await sample(t, 2);
  const handIn = enable(f);
  for (const parcel of [1, 2]) await f.ship({ parcel, parcels: 2 });
  await f.book();
  f.move(0);
  f.register();
  handIn();
  await f.finish();
  f.register(2, 2);
  assert.throws(() => handIn(2), /RETURN_POSSESSION_REQUIRED/);
  assert.equal(f.read().claims.find((c) => c.id.endsWith("R2")).status, "open");
});
test("With no timely evidence a manual click cannot re-open the released amount. The real return path remains available", async (t) => {
  const f = await delivered(t);
  const handIn = enable(f);
  f.register();
  f.set("2026-12-15T10:00Z");
  const released = f.read();
  assert.equal(released.expiredCents, 501);
  assert.throws(() => handIn(), /RETURN_SCAN_REVIEW_REQUIRED/);
  assert.deepEqual(f.read(), released);
  await f.finish();
  assert.equal(f.read().creditedCents, 501);
});
test("Use the earlier withdrawal clock only on the units it covered", async (t) => {
  const f = await delivered(t);
  const handIn = enable(f);
  withdraw(f.s, f.buyer, f.id, {
    sellerId: f.sellerId,
    revision: 0,
    items: [{ offerId: f.offerId, units: 1 }],
    language: "nl",
  });
  f.set("2026-12-01T10:00Z");
  f.register(2);
  f.set("2026-12-15T10:00Z");
  assert.equal(f.read().heldCents, 995);
  assert.throws(() => handIn(), /RETURN_SCAN_REVIEW_REQUIRED/);
  assert.equal(f.read().expiredCents, 501);
  assert.equal(f.read().heldCents, 995);
});
test("Suspended or rebound issuers cannot acquire a new return observation", async (t) => {
  const f = await delivered(t);
  const handIn = enable(f);
  f.register();
  f.s.db
    .prepare("UPDATE sellers SET state='suspended' WHERE id=?")
    .run(f.sellerId);
  assert.throws(() => handIn(), /RETURN_ROUND_CHANGED/);
  f.s.db
    .prepare(
      "UPDATE sellers SET state='approved',company='another-company' WHERE id=?",
    )
    .run(f.sellerId);
  assert.throws(() => handIn(), /RETURN_ROUND_CHANGED/);
  assert.equal(
    f.s.db.prepare("SELECT count(*) as n FROM test_return_scans").get().n,
    0,
  );
});

test("Reconciliation still counts a recorded withdrawal when the order view has no mailbox installed", async (t) => {
  const f = await delivered(t);
  const reader = connection(t, f.s);
  reader.testMailbox = null;
  withdraw(f.s, f.buyer, f.id, {
    sellerId: f.sellerId,
    revision: 0,
    items: [{ offerId: f.offerId, units: 1 }],
    language: "nl",
  });
  const read = () => sellerOverview(reader, f.a).summary;
  assert.equal(f.read().heldCents, 501);
  assert.equal(read().heldCents, 501);
  assert.deepEqual(read(), f.read());
  assert.equal(reader.order(f.buyer, f.id).portions[0].withdrawals, undefined);
  assert.equal(reader.order(f.a, f.id).portions[0].withdrawals, undefined);
  f.set("2026-12-01T10:00Z");
  f.register(2);
  f.set("2026-12-15T10:00Z");
  assert.deepEqual(read(), f.read());
  assert.equal(read().heldCents, 995);
  assert.equal(read().expiredCents, 501);
  assert.doesNotMatch(
    JSON.stringify(read()),
    /email|contact|checkout|message|sha256|@/i,
  );
});

test("An older scan with no matching delivery requires review. It can neither release money nor imply that a refund happened", async (t) => {
  const f = await sample(t);
  enable(f);
  f.register();
  const { s, sellerId, id, admin } = f;
  s.db
    .prepare("INSERT INTO test_return_scans VALUES(?,?,?,?,?,?,?,?,?)")
    .run(
      id,
      sellerId,
      "test-a",
      1,
      f.offerId,
      1,
      s.now(),
      s.now(),
      s.require(admin, "admin").user,
    );
  f.set("2026-12-21T11:00Z");
  const part = s.order(f.a, id).portions[0];
  assert.equal(part.testReturnScan.review, true);
  assert.equal(f.read().claims[0].status, "review");
  assert.equal(f.read().upcomingCents, null);
  assert.equal(f.read().heldCents, 501);
  assert.equal(f.read().creditedCents, 0);
  assert.ok(f.view().tasks.some((t) => t.kind === "check"));
});
