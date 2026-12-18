# BORVAT fairness — NL shadow monitoring (trial specification)

Status: isolated Draft implementation of Sam's approved fairness plan
(2026-12-18). This is a monitoring trial, not an activation policy.

## What this does

- Calculates shadow buy-box scores for the Netherlands with the approved
  weights: delivered price 40, proven shipping 25, stock 15, returns 10,
  store rating 10.
- Decides eligibility before ranking: unpublished or out-of-stock offers
  never enter the shadow buy box.
- Breaks exact ties by an announced deterministic rotation
  (seed + offer id), never by owner identity. At equal totals,
  documented evidence ranks before «غير مثبت».
- Caps unknown shipping, for ranking only, at the worst documented
  shipping score among eligible competitors, so an offer with unknown
  shipping never beats an otherwise identical documented offer. The
  component stays null/unproven in the audit; the cap is recorded as
  `comparisonCaps.provenShipping`.
- Records an audit decision: rule version, rotation seed, weights,
  decisive inputs, component scores, and unproven («غير مثبت») parts.
- Computes the visible trust battery (new/active/bronze/silver/gold)
  separately from the internal consecutive-decline counter (0–5).
  Documented grace breaks the sequence: decline, decline, grace,
  decline leaves the counter at 1. No-order and small-sample weeks
  neither advance nor reset it.
- Keeps gold (earned trust level, gold star) separate from VIP
  (tools subscription). VIP and sponsored status carry no ranking
  weight. BORVAT's own store does not start gold.
- Attributes delay to seller, carrier, or BORVAT warehouse before any
  future deduction is even considered.
- Persists each shadow decision as an append-only audit record with a
  deterministic idempotency key (`decisionId` from cycle id, rule
  version, rotation seed, decisive inputs, and scores; owner identity
  excluded). Re-running the same cycle inserts no duplicate.
- Runs one isolated cycle through `runShadowCycle(store, input)`:
  calculate, persist, report. The trial file store is append-only
  JSONL (`scripts/fairness-shadow-file-store.ts`) and the fake-data
  runner is `scripts/fairness-shadow-cycle.ts`. No scheduler is wired
  and no real data is read.

## What this deliberately does not do

- No visibility, search, catalog, or buy-box change in the live store.
- No penalties, no store closure, no funds freeze. Closure/freeze stay
  outside implementation pending separate human and legal review
  (P2B/DSA transparency as applicable).
- No migration, no production data, no merge, no publish.

Every decision object carries `effects` with all four flags false:
`changesVisibility`, `appliesPenalty`, `closesStore`, `freezesFunds`.

## Acceptance test

`apps/marketplace/scripts/fairness-shadow.test.ts` proves the first
acceptance test: swapping the owner account identity between two
otherwise identical offers (same price, shipping, stock, and every
other decisive input) changes neither scores nor order. It also covers
eligibility, VIP/sponsored neutrality, unproven-is-not-zero,
unknown-vs-documented shipping (unknown never ahead on identical
offers, fast or slow documented shipping), battery/
counter separation, grace reset, gold-vs-VIP, delay attribution, and
idempotent persistence of one isolated shadow cycle (in-memory and
JSONL file store read back).
