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
  (seed + offer id), never by owner identity.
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
eligibility, VIP/sponsored neutrality, unproven-is-not-zero, battery/
counter separation, grace reset, gold-vs-VIP, and delay attribution.
