/**
 * Append-only JSONL file store for isolated fairness shadow cycles.
 * Local/trial use only: no production data, no store ranking effect.
 */
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import type {
  ShadowDecisionRecord,
  ShadowDecisionStore,
} from "../src/lib/fairness/shadow-persistence.ts";

export class JsonlShadowDecisionStore implements ShadowDecisionStore {
  readonly #path: string;

  constructor(path: string) {
    this.#path = path;
  }

  async list(): Promise<ShadowDecisionRecord[]> {
    let text: string;
    try {
      text = await readFile(this.#path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    return text
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as ShadowDecisionRecord);
  }

  async append(record: ShadowDecisionRecord) {
    const existing = (await this.list()).find((entry) => entry.decisionId === record.decisionId);
    if (existing) return { inserted: false, record: existing };
    await mkdir(dirname(this.#path), { recursive: true });
    await appendFile(this.#path, `${JSON.stringify(record)}\n`, "utf8");
    return { inserted: true, record };
  }
}
