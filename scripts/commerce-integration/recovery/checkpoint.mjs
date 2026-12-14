/** Private recovery for the three synthetic SQLite exercises only. All paths
 * belong to this drill. No uploads, published backups or production adapters. */
import {
  mkdtempSync,
  lstatSync,
  realpathSync,
  readFileSync,
  readdirSync,
  copyFileSync,
  writeFileSync,
  chmodSync,
  rmSync,
  constants,
  renameSync,
  createReadStream,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync, backup } from "node:sqlite";

export const databases = Object.freeze([
  "orders.sqlite",
  "simulated-provider.sqlite",
  "simulated-warehouse.sqlite",
]);
const marker = ".borvat-synthetic-only",
  format = "borvat-lab-checkpoint-v1";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function fileDigest(path) {
  const digest = createHash("sha256");
  for await (const part of createReadStream(path)) digest.update(part);
  return digest.digest("hex");
}
function regular(path) {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info?.isFile() || info.nlink !== 1 || realpathSync(path) !== path)
    throw Error("Expected one ordinary lab file");
  return info.size;
}
function verifySqlite(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const result = db.prepare("PRAGMA integrity_check").all();
    if (
      result.length !== 1 ||
      result[0].integrity_check !== "ok" ||
      db.prepare("PRAGMA foreign_key_check").get()
    )
      throw Error("Invalid SQLite checkpoint");
  } finally {
    db.close();
  }
}
export function recoveryExercise() {
  const root = realpathSync(
    mkdtempSync(join(tmpdir(), "borvat-test-recovery-")),
  );
  const uid = randomUUID(),
    instances = new Set(),
    sealed = new Map();
  let closed = false;
  function active() {
    if (closed || realpathSync(root) !== root || lstatSync(root).mode & 0o077)
      throw Error("Private rehearsal required");
  }
  function empty() {
    active();
    const path = mkdtempSync(join(root, "instance-"));
    writeFileSync(join(path, marker), uid, { flag: "wx", mode: 0o600 });
    instances.add(path);
    return path;
  }
  function discard(path) {
    active();
    if (!instances.delete(path)) throw Error("Unknown lab instance");
    rmSync(path, { recursive: true });
  }
  function close() {
    if (closed) return;
    active();
    closed = true;
    rmSync(root, { recursive: true });
  }
  async function checkpoint(dir, { afterCopy } = {}) {
    active();
    if (
      !instances.has(dir) ||
      realpathSync(dir) !== dir ||
      lstatSync(dir).mode & 0o077 ||
      !regular(join(dir, marker)) ||
      readFileSync(join(dir, marker), "utf8") !== uid
    )
      throw Error("Private rehearsal instance required");
    const temp = mkdtempSync(join(root, "staging-"));
    const locks = [];
    let published = false;
    try {
      // Drain application handlers before starting. Take the write reservation
      // on all files in a fixed order before reading any page. Separate backup
      // readers include committed pages that still live in the write-ahead logs.
      for (const name of databases) {
        const dbPath = join(dir, name);
        regular(dbPath);
        const guard = new DatabaseSync(dbPath);
        locks.push(guard);
        guard.exec("PRAGMA busy_timeout=0; BEGIN IMMEDIATE");
      }
      const at = new Date().toISOString();
      const files = [];
      for (const name of databases) {
        const input = new DatabaseSync(join(dir, name), { readOnly: true });
        const target = join(temp, name);
        try {
          await backup(input, target);
        } finally {
          input.close();
        }
        chmodSync(target, 0o600);
        files.push({
          name,
          bytes: regular(target),
          sha256: await fileDigest(target),
        });
        await afterCopy?.(name);
      }
      const manifest = JSON.stringify({ format, uid, at, files }) + "\n";
      const receipt = hash(manifest);
      const path = join(root, "sealed-" + receipt);
      writeFileSync(join(temp, "manifest.json"), manifest, {
        flag: "wx",
        mode: 0o600,
        flush: true,
      });
      renameSync(temp, path);
      sealed.set(receipt, path);
      published = true;
      return Object.freeze({
        receipt,
        path,
        at,
        bytes: files.reduce((sum, f) => sum + f.bytes, 0),
      });
    } finally {
      for (const lock of locks.reverse()) lock.close();
      if (!published) rmSync(temp, { recursive: true, force: true });
    }
  }
  async function restore(receipt, validate) {
    active();
    const copy = sealed.get(receipt);
    if (!copy || realpathSync(copy) !== copy || lstatSync(copy).mode & 0o077)
      throw Error("Unknown recovery receipt");
    const list = readdirSync(copy).sort();
    if (
      JSON.stringify(list) !==
      JSON.stringify([...databases, "manifest.json"].sort())
    )
      throw Error("Incomplete recovery set");
    const manifest = join(copy, "manifest.json");
    if (regular(manifest) > 4096) throw Error("Invalid manifest size");
    const input = readFileSync(manifest);
    if (hash(input) !== receipt) throw Error("Manifest changed");
    const data = JSON.parse(input);
    if (
      data.format !== format ||
      data.uid !== uid ||
      data.files.length !== databases.length
    )
      throw Error("Unrelated checkpoint");
    const dir = empty();
    try {
      for (const [i, name] of databases.entries()) {
        const source = join(copy, name),
          target = join(dir, name),
          entry = data.files[i];
        if (name !== entry.name || regular(source) !== entry.bytes)
          throw Error("Recovery file changed");
        copyFileSync(source, target, constants.COPYFILE_EXCL);
        chmodSync(target, 0o600);
        if ((await fileDigest(target)) !== entry.sha256)
          throw Error("Recovery file changed");
        verifySqlite(target);
      }
      // Require the drill to compare cross-service business invariants too.
      if (typeof validate !== "function" || (await validate(dir)) !== true)
        throw Error("Recovery checks incomplete");
      return dir;
    } catch (error) {
      discard(dir);
      throw error;
    }
  }
  return { empty, discard, checkpoint, restore, close };
}
