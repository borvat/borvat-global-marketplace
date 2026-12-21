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
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`);
  return `{${entries.join(",")}}`;
}

const byOffer = (a: { offerId: string }, b: { offerId: string }) =>
  a.offerId < b.offerId ? -1 : a.offerId > b.offerId ? 1 : 0;
function decisivePayload(cycleId: string, audit: ShadowDecisionAudit, originalOrder = false) {
  const decisiveInputs = [...audit.decisiveInputs],
    scores = [...audit.scores];
  if (!originalOrder) {
    decisiveInputs.sort(byOffer);
    scores.sort(byOffer);
  }
  return stableStringify({
    cycleId,
    ruleVersion: audit.ruleVersion,
    country: audit.country,
    mode: audit.mode,
    rotationSeed: audit.rotationSeed,
    weights: audit.weights,
    rankedOfferIds: audit.rankedOfferIds,
    decisiveInputs,
    scores: scores.map((score) => ({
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
}

// Keep the trial's legacy identifier readable. Never use a short identifier
// alone to decide a replay. Compare the full decisive payload as well.
function identifier(payload: string) {
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fairness-shadow-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function shadowDecisionId(cycleId: string, audit: ShadowDecisionAudit): string {
  return identifier(decisivePayload(cycleId, audit));
}

function assertCycle(cycleId: string, time: string) {
  if (
    typeof cycleId !== "string" ||
    !cycleId.trim() ||
    cycleId !== cycleId.trim() ||
    cycleId.length > 180 ||
    typeof time !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(time) ||
    !Number.isFinite(Date.parse(time)) ||
    new Date(time).toISOString().slice(0, 19) !== time.slice(0, 19)
  )
    throw new Error("invalid_shadow_cycle");
}

export function verifyShadowRecord(record: ShadowDecisionRecord) {
  try {
    assertCycle(record.cycleId, record.recordedAt);
    const audit = record.audit;
    const hash = identifier(decisivePayload(record.cycleId, audit));
    if (
      record.mode !== FAIRNESS_MODE ||
      record.country !== FAIRNESS_SHADOW_COUNTRY ||
      record.ruleVersion !== audit.ruleVersion ||
      audit.mode !== record.mode ||
      audit.country !== record.country ||
      stableStringify(record.effects) !== stableStringify(FAIRNESS_EFFECTS) ||
      stableStringify(audit.effects) !== stableStringify(FAIRNESS_EFFECTS) ||
      (record.decisionId !== hash &&
        record.decisionId !== identifier(decisivePayload(record.cycleId, audit, true)))
    )
      throw new Error("inconsistent decision");
    // Recompute the decision from the recorded facts. The owner and VIP
    // attributes are intentionally irrelevant to scoring.
    const owners = new Map(audit.scores.map((s) => [s.offerId, s.ownerAccountId]));
    const replay = rankShadowOffers(
      audit.decisiveInputs.map((fact) => ({
        ...fact,
        ownerAccountId: owners.get(fact.offerId) ?? "",
        sellerId: "audit-replay",
        vipSubscription: "standard",
      })),
      audit.rotationSeed,
    );
    if (stableStringify(replay) !== stableStringify(audit))
      throw new Error("inconsistent evidence");
  } catch {
    throw new Error("invalid_shadow_record");
  }
}

export function existingDecision(records: ShadowDecisionRecord[], next: ShadowDecisionRecord) {
  verifyShadowRecord(next);
  const nextBody = decisivePayload(next.cycleId, next.audit);
  return records.find((record) => {
    if (record.decisionId !== next.decisionId && record.cycleId !== next.cycleId) return false;
    const same = decisivePayload(record.cycleId, record.audit) === nextBody;
    if (!same && record.decisionId === next.decisionId) throw new Error("shadow_decision_conflict");
    return same;
  });
}

export function buildShadowDecisionRecord(input: ShadowCycleInput): ShadowDecisionRecord {
  assertCycle(input.cycleId, input.recordedAt);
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
  const { inserted, record: saved } = await store.append(record);
  return {
    decisionId: saved.decisionId,
    cycleId: saved.cycleId,
    inserted,
    rankedOfferIds: [...saved.audit.rankedOfferIds],
    effects: FAIRNESS_EFFECTS,
  };
}

/** In-memory append-only store for tests and isolated trials. */
export class InMemoryShadowDecisionStore implements ShadowDecisionStore {
  readonly #records: ShadowDecisionRecord[] = [];

  async append(record: ShadowDecisionRecord) {
    const existing = existingDecision(this.#records, record);
    if (existing) return { inserted: false, record: structuredClone(existing) };
    this.#records.push(structuredClone(record));
    return { inserted: true, record: structuredClone(record) };
  }

  async list() {
    return structuredClone(this.#records);
  }
}
