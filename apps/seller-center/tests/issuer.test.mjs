import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createDesk,
  shops,
  command,
  dispatch,
  statement,
  companyUsage,
  restoreDesk,
  saveDesk,
  requested,
} from "../src/workflows.mjs";

const step = (s, k, p, at) => dispatch(s, command(s, k, p, at));
const enable = (s) => step(s, "consent", { delegated: true });
const issue = (s, mode = "delegated", at = s.at) =>
  step(s, "issue", { id: requested(s)[0].id, mode }, at);
const rows = () =>
  Object.fromEntries(
    Object.keys(shops).map((key) => [
      key,
      { s: createDesk(key), storage: "storage" },
    ]),
  );
const week = (shelf, key = "noord") => companyUsage(key, shelf).weeks[0];

test("four test stores under three entities share exactly one allowance per company, without sharing stock, consent or statements", () => {
  const shelf = rows();
  const active = shelf.noord.s;
  const peer = shelf.atelier.s;
  assert.equal(peer.company, active.company);
  assert.notEqual(peer.seller, active.seller);
  assert.deepEqual(week(shelf, "atelier"), week(shelf));
  assert.equal(week(shelf).quantity, 10);
  assert.equal(week(shelf).feeCents, 0);
  assert.equal(new Set(Object.values(shops).map((row) => row.company)).size, 3);
  assert.equal(Object.keys(shelf).length, 4);
  const localStatement = statement(active);
  shelf.atelier.s = issue(enable(peer));
  assert.equal(week(shelf).quantity, 11);
  assert.equal(week(shelf).feeCents, 7);
  assert.equal(week(shelf, "linde").feeCents, 0);
  assert.equal(week(shelf, "mare").feeCents, 0);
  assert.equal(active.delegated, false);
  assert.throws(() => issue(active), /consent/);
  assert.throws(
    () =>
      dispatch(
        active,
        command(shelf.atelier.s, "consent", { delegated: true }),
      ),
    /scope/,
  );
  assert.throws(() => restoreDesk("noord", saveDesk(shelf.atelier.s)), /scope/);
  assert.equal(shelf.noord.s, active);
  assert.deepEqual(statement(shelf.noord.s), localStatement);
  assert.equal(week(shelf).originals[10].store, "atelier");
  shelf.noord.s = issue(enable(active), "own");
  assert.equal(week(shelf).feeCents, 7);
  shelf.noord.s = issue(shelf.noord.s, "delegated", shelf.atelier.s.at + 1);
  assert.equal(week(shelf, "atelier").feeCents, 14);
  assert.equal(week(shelf).originals[11].store, "noord");
  assert.deepEqual(
    statement(shelf.noord.s),
    statement(active, shelf.noord.s.at),
  );
  const restored = Object.fromEntries(
    Object.entries(shelf).map(([key, v]) => [
      key,
      { s: restoreDesk(key, saveDesk(v.s)), storage: "storage" },
    ]),
  );
  assert.deepEqual(week(restored), week(shelf));
});
test("an incomplete related store withholds the company's estimate and does not affect a different company", () => {
  for (const mute of [
    (d) => delete d.atelier,
    (d) => (d.atelier = d.noord),
    (d) => (d.atelier = d.mare),
    (d) => (d.atelier.storage = "damagedSession"),
    (d) => (d.atelier.s.seller = "test-mare"),
    (d) => (d.atelier.s.company = "sample-co-2"),
    (d) => (d.atelier.s.invoices[0].order = d.noord.s.invoices[0].order),
    (d) => (d.atelier.s.invoices[0].id = d.noord.s.invoices[0].id),
    (d) => (d.atelier.s.invoices[0].issuedAt = d.atelier.s.at + 1),
    (d) => d.noord.s.invoices.pop(),
  ]) {
    const shelf = rows();
    mute(shelf);
    assert.deepEqual(
      companyUsage("noord", shelf),
      { state: "unavailable" },
      String(mute),
    );
    assert.equal(week(shelf, "linde").quantity, 10);
  }
});
test("the two shops share the Amsterdam issue week across reloads even if the other shop's tab was idle", () => {
  const shelf = rows();
  shelf.atelier.s = issue(
    enable(shelf.atelier.s),
    "delegated",
    Date.parse("2026-12-20T23:00:00Z"),
  );
  const monday = week(shelf);
  assert.equal(monday.from, "2026-12-21");
  assert.equal(monday.quantity, 1);
  assert.equal(monday.feeCents, 0);
  assert.equal(monday.originals[0].store, "atelier");
  assert.deepEqual(week(shelf, "atelier"), monday);
  assert.equal(companyUsage("noord", shelf).weeks[1].quantity, 10);
});
