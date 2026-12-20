import test from "node:test";
import assert from "node:assert/strict";
import { clipDeadline, playable, delayUntil } from "../src/lib/reels/playback-window";

const start = { utc: 1_800_000_000_000, elapsed: 255.5 };
const signed = { validUntil: start.utc + 65000, lifetimeMs: 65000 };
const grant = clipDeadline(signed, start)!;
test("a slow media response consumes the budget even when the device is behind", () => {
  const device = { ...start, utc: start.utc - 86400000 };
  const value = clipDeadline(signed, device)!;
  assert.equal(
    delayUntil(value, { utc: device.utc + 10125, elapsed: device.elapsed + 10125 }),
    54875,
  );
  assert.equal(
    playable(value, { utc: device.utc + 65000, elapsed: device.elapsed + 65000 }),
    false,
  );
});
test("neither a backwards adjustment nor a suspended elapsed clock can extend the original window", () => {
  assert.ok(playable(grant, { utc: start.utc + 64999, elapsed: start.elapsed + 64999.5 }));
  assert.equal(
    delayUntil(grant, { utc: start.utc + 64999, elapsed: start.elapsed + 64999.5 }),
    0.5,
  );
  assert.equal(playable(grant, { utc: start.utc + 59000, elapsed: start.elapsed + 66000 }), false);
  assert.equal(playable(grant, { utc: start.utc + 65000, elapsed: start.elapsed + 1 }), false);
  assert.equal(playable(grant, { utc: start.utc + 1, elapsed: NaN }), false);
  assert.equal(playable(grant, { utc: NaN, elapsed: 64 }), false);
});
test("the absolute end can shorten the elapsed duration but never lengthen it", () => {
  const limit = clipDeadline({ ...signed, validUntil: start.utc + 1700 }, start)!;
  assert.equal(delayUntil(limit, start), 1700);
  assert.equal(playable(limit, { ...start, elapsed: start.elapsed + 1700 }), false);
  assert.equal(clipDeadline({ ...signed, validUntil: start.utc }, start), null);
  assert.equal(clipDeadline({ ...signed, validUntil: start.utc - 800 }, start), null);
});
test("unknown, fractional or unbounded grants are withheld", () => {
  for (const bad of [0, -5, 1.3, NaN, Infinity, 3600001, Number.MAX_SAFE_INTEGER]) {
    assert.equal(clipDeadline({ ...signed, lifetimeMs: bad }, start), null);
  }
  for (const bad of [NaN, Infinity, 0, 1.5])
    assert.equal(clipDeadline({ ...signed, validUntil: bad }, start), null);
  assert.equal(clipDeadline(signed, { ...start, elapsed: NaN }), null);
  assert.equal(playable({}, start), false);
  assert.equal(playable({ mediaValidUntil: signed.validUntil }, start), false);
  assert.equal(playable({ mediaElapsedUntil: 2000 }, start), false);
});
