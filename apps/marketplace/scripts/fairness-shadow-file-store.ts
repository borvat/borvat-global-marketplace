/** Local synthetic monitoring only. No ranking or account writes. */
import { constants } from "node:fs";
import { mkdir, open, unlink } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  existingDecision,
  verifyShadowRecord,
  type ShadowDecisionRecord,
  type ShadowDecisionStore,
} from "../src/lib/fairness/shadow-persistence.ts";

// Two objects may open the same path. Serialize within this worker, and
// require an exclusive sidecar for independent processes. A competing
// process has to retry. Never delete another writer's lock.
const queues = new Map<string, Promise<void>>();
function serialize<T>(path: string, fn: () => Promise<T>) {
  const prior = queues.get(path) ?? Promise.resolve();
  const task = prior.then(fn);
  const tail = task.then(
    () => {},
    () => {},
  );
  queues.set(path, tail);
  void tail.then(() => {
    if (queues.get(path) === tail) queues.delete(path);
  });
  return task;
}

export class JsonlShadowDecisionStore implements ShadowDecisionStore {
  readonly #path: string;

  constructor(path: string) {
    this.#path = resolve(path);
  }

  async #read(): Promise<ShadowDecisionRecord[]> {
    let file;
    try {
      file = await open(this.#path, constants.O_RDONLY | constants.O_NOFOLLOW);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    try {
      const text = await file.readFile("utf8");
      if (text === "") return [];
      if (!text.endsWith("\n")) throw new Error("invalid_shadow_record");
      const seen = new Set<string>();
      return text
        .slice(0, -1)
        .split("\n")
        .map((line) => {
          let record: ShadowDecisionRecord;
          try {
            record = JSON.parse(line) as ShadowDecisionRecord;
          } catch {
            throw new Error("invalid_shadow_record");
          }
          verifyShadowRecord(record);
          if (seen.has(record.decisionId)) throw new Error("invalid_shadow_record");
          seen.add(record.decisionId);
          return record;
        });
    } finally {
      await file.close();
    }
  }

  list() {
    return serialize(this.#path, () => this.#read());
  }

  append(input: ShadowDecisionRecord) {
    const record = structuredClone(input);
    return serialize(this.#path, async () => {
      await mkdir(dirname(this.#path), { recursive: true, mode: 0o700 });
      const lockPath = this.#path + ".lock";
      const lock = await open(lockPath, "wx", 0o600);
      try {
        const existing = existingDecision(await this.#read(), record);
        if (existing) return { inserted: false, record: existing };
        const file = await open(
          this.#path,
          constants.O_CREAT | constants.O_APPEND | constants.O_WRONLY | constants.O_NOFOLLOW,
          0o600,
        );
        try {
          await file.appendFile(`${JSON.stringify(record)}\n`, "utf8");
          await file.sync();
        } finally {
          await file.close();
        }
        return { inserted: true, record };
      } finally {
        await lock.close();
        await unlink(lockPath);
      }
    });
  }
}
