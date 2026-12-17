# BORVAT trust badge (MVP, Draft)

The badge is awarded by BORVAT, never self-awarded by a seller. It is
active only while **all five** criteria have current verified evidence:

1. Identity
2. Stock
3. Shipping process
4. Returns process
5. Compliance documents

Rules:

- Evidence references are private; public surfaces only see the active
  badge, criterion names and expiry (`seller_trust_badge_public`).
- Verification, decision and revocation are admin/service-role RPCs
  (`verify_seller_trust_evidence`, `decide_seller_trust_badge`,
  `revoke_seller_trust_badge`). Authenticated sellers have no write
  grants on evidence or badge tables.
- The badge expires at the earliest evidence expiry and can be revoked
  immediately; expired/revoked/partial badges render nothing. Revocation
  remains effective through evidence verification and recompute until an
  explicit admin/service reactivation decision.
- Display surfaces: product page, reel card (compact), seller page.
- No claim beyond the five checked criteria may be shown.

The migration in this PR is **not applied**. Apply only to staging
first, regenerate Supabase types there, and verify seller isolation
(seller cannot insert/update evidence or badges) before any release.
