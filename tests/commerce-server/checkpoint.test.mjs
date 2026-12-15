import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import {
  readFileSync,
  writeFileSync,
  readdirSync,
  copyFileSync,
  renameSync,
  lstatSync,
  existsSync,
} from "node:fs";
import {
  recoveryExercise,
  databases,
} from "../../scripts/commerce-integration/recovery/checkpoint.mjs";

function setup(t) {
  const drill = recoveryExercise();
  const dir = drill.empty();
  const dbs = databases.map((name, i) => {
    const db = new DatabaseSync(join(dir, name));
    db.exec(
      "PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; PRAGMA busy_timeout=0; CREATE TABLE fixture(n INTEGER PRIMARY KEY);INSERT INTO fixture VALUES(" +
        i +
        ")",
    );
    return db;
  });
  t.after(() => {
    for (const db of dbs) db.close();
    drill.close();
  });
  const verify = (path) =>
    databases.every((name, i) => {
      const db = new DatabaseSync(join(path, name), { readOnly: true });
      try {
        return db.prepare("SELECT n FROM fixture").get().n === i;
      } finally {
        db.close();
      }
    });
  return { drill, dir, dbs, verify };
}
test("a complete copy includes committed WAL data, excludes later writes and holds all three writers throughout", async (t) => {
  const { drill, dir, dbs, verify } = setup(t);
  let blocked = 0;
  const set = await drill.checkpoint(dir, {
    afterCopy: () => {
      for (const db of dbs) {
        assert.throws(() => db.exec("UPDATE fixture SET n=10"), /locked/);
        blocked++;
      }
    },
  });
  assert.equal(blocked, 9);
  assert.deepEqual(
    readdirSync(set.path).sort(),
    [...databases, "manifest.json"].sort(),
  );
  for (const db of dbs) db.exec("UPDATE fixture SET n=22");
  const restored = await drill.restore(set.receipt, verify);
  assert.notEqual(restored, dir);
  assert.ok(verify(restored));
  assert.equal(verify(dir), false);
  for (const name of databases)
    assert.equal(lstatSync(join(restored, name)).mode & 0o077, 0);
  const fresh = await drill.restore(set.receipt, verify);
  assert.notEqual(fresh, restored);
  drill.discard(restored);
  assert.ok(verify(fresh));
});
test("a busy final writer, interrupted backup or failed acceptance releases locks and publishes no partial copy", async (t) => {
  const { drill, dir, dbs, verify } = setup(t);
  dbs[2].exec("BEGIN IMMEDIATE");
  await assert.rejects(drill.checkpoint(dir), /locked/);
  dbs[2].exec("ROLLBACK");
  await assert.rejects(
    drill.checkpoint(dir, {
      afterCopy: (name) => {
        if (name === databases[1]) throw Error("power cut");
      },
    }),
    /power cut/,
  );
  for (const db of dbs) db.exec("BEGIN IMMEDIATE; ROLLBACK;");
  assert.deepEqual(readdirSync(join(dir, "..")), [dir.split("/").at(-1)]);
  const set = await drill.checkpoint(dir);
  let rejected;
  await assert.rejects(
    drill.restore(set.receipt, (p) => {
      rejected = p;
      return false;
    }),
    /Recovery checks/,
  );
  assert.equal(existsSync(rejected), false);
  assert.ok(verify(await drill.restore(set.receipt, verify)));
});
test("a mixed generation, truncated copy, changed byte, extra WAL, missing file or modified manifest cannot be restored", async (t) => {
  const { drill, dir, dbs, verify } = setup(t);
  const previous = await drill.checkpoint(dir);
  dbs[1].exec("UPDATE fixture SET n=44");
  const paths = databases;
  const path = (p, name = paths[1]) => join(p, name);
  for (const attack of [
    (p) => copyFileSync(path(previous.path), path(p)),
    (p) => writeFileSync(path(p), "short"),
    (p) => {
      const bytes = readFileSync(path(p));
      bytes[bytes.length - 4] ^= 1;
      writeFileSync(path(p), bytes);
    },
    (p) => writeFileSync(path(p) + "-wal", "extra"),
    (p) => renameSync(path(p), path(p) + ".moved"),
    (p) => writeFileSync(path(p, "manifest.json"), "{}"),
  ]) {
    const set = await drill.checkpoint(dir);
    attack(set.path);
    let opened = false;
    await assert.rejects(
      drill.restore(set.receipt, () => {
        opened = true;
        return true;
      }),
      /changed|Incomplete/,
    );
    assert.equal(opened, false);
  }
  await assert.rejects(
    drill.restore("0".repeat(64), verify),
    /Unknown recovery/,
  );
  assert.ok(verify(await drill.restore(previous.receipt, verify)));
});
test("a valid SQLite file with an inconsistent relation cannot pass the recovery check", async (t) => {
  const { drill, dir, dbs } = setup(t);
  dbs[2].exec(
    "PRAGMA foreign_keys=OFF; CREATE TABLE child(f INTEGER REFERENCES fixture(n)); INSERT INTO child VALUES(55)",
  );
  const set = await drill.checkpoint(dir);
  await assert.rejects(
    drill.restore(set.receipt, () => true),
    /Invalid SQLite checkpoint/,
  );
});
