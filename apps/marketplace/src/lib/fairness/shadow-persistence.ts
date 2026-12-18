/**
 * Persistence for NL fairness shadow decisions.
 *
 * Shadow only: records are append-only audit evidence. Nothing here is
 * wired into catalog/search/buy-box visibility, penalties, closure, or
 * funds handling. A store implementation may be file-backed locally or
 * database-backed later; activation remains a separate Sam/legal gate.
 */
import {
  FAIRNESS_EFFECTS,
  FAIRNESS_MODE,
  FAIRNESS_SHADOW_COUNTRY,
  rankShadowOffers,
  type ShadowDecisionAudit,
  type ShadowOffer,
} from "./shadow.ts";

export interface ShadowDecisionRecord {
  /** Deterministic idempotency key for one cycle + decisive inputs. */
  decisionId: string;
  cycleId: string;
  recordedAt: string;
  country: typeof FAIRNESS_SHADOW_COUNTRY;
  mode: typeof FAIRNESS_MODE;
  ruleVersion: string;
  effects: typeof FAIRNESS_EFFECTS;
  audit: ShadowDecisionAudit;
}

export interface ShadowDecisionStore {
  /**
   * Append one record. Implementations must be append-only and
   * idempotent by decisionId: appending the same decision again must
   * not create a second record.
   */
  append(
    record: ShadowDecisionRecord,
  ): Promise<{ inserted: boolean; record: ShadowDecisionRecord }>;
  list(): Promise<ShadowDecisionRecord[]>;
}

export interface ShadowCycleInput {
  cycleId: string;
  recordedAt: string;
  rotationSeed: string;
  offers: ShadowOffer[];
}

export interface ShadowCycleResult {
  decisionId: string;
  cycleId: string;
  inserted: boolean;
  rankedOfferIds: string[];
  effects: typeof FAIRNESS_EFFECTS;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`);
  return `{${entries.join(",")}}`;
}

/** FNV-1a over the stable decisive payload; owner identity excluded. */
export function shadowDecisionId(cycleId: string, audit: ShadowDecisionAudit): string {
  const payload = stableStringify({
    cycleId,
    ruleVersion: audit.ruleVersion,
    country: audit.country,
    mode: audit.mode,
    rotationSeed: audit.rotationSeed,
    weights: audit.weights,
    rankedOfferIds: audit.rankedOfferIds,
    decisiveInputs: audit.decisiveInputs,
    scores: audit.scores.map((score) => ({
      offerId: score.offerId,
      eligible: score.eligible,
      eligibilityReasons: score.eligibilityReasons,
      total: score.total,
      components: score.components,
      unproven: score.unproven,
      comparisonCaps: score.comparisonCaps,
      tieGroup: score.tieGroup,
      rotationKey: score.rotationKey,
    })),
  });
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fairness-shadow-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function buildShadowDecisionRecord(input: ShadowCycleInput): ShadowDecisionRecord {
  const audit = rankShadowOffers(input.offers, input.rotationSeed);
  return {
    decisionId: shadowDecisionId(input.cycleId, audit),
    cycleId: input.cycleId,
    recordedAt: input.recordedAt,
    country: FAIRNESS_SHADOW_COUNTRY,
    mode: FAIRNESS_MODE,
    ruleVersion: audit.ruleVersion,
    effects: FAIRNESS_EFFECTS,
    audit,
  };
}

/**
 * Run exactly one isolated shadow cycle: calculate, persist the audit
 * record, and report. It cannot change store ranking or visibility and
 * applies no penalty, closure, or funds freeze.
 */
export async function runShadowCycle(
  store: ShadowDecisionStore,
  input: ShadowCycleInput,
): Promise<ShadowCycleResult> {
  const record = buildShadowDecisionRecord(input);
  const { inserted } = await store.append(record);
  return {
    decisionId: record.decisionId,
    cycleId: record.cycleId,
    inserted,
    rankedOfferIds: record.audit.rankedOfferIds,
    effects: FAIRNESS_EFFECTS,
  };
}

/** In-memory append-only store for tests and isolated trials. */
export class InMemoryShadowDecisionStore implements ShadowDecisionStore {
  readonly #records: ShadowDecisionRecord[] = [];

  async append(record: ShadowDecisionRecord) {
    const existing = this.#records.find((entry) => entry.decisionId === record.decisionId);
    if (existing) return { inserted: false, record: existing };
    this.#records.push(structuredClone(record));
    return { inserted: true, record };
  }

  async list() {
    return structuredClone(this.#records);
  }
}
