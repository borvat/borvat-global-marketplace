# BORVAT Reels MVP

Base: PR #39 head `feature/borvat-signature` at `a6080c0b8dc862e728c7d49c2953e4c8fee41c83`.
Branch: `feature/borvat-reels`.
PR target: `feature/borvat-signature` (not `main`).
State: Draft; no merge, deploy or external publishing.

## Included

- Offer-bound shoppable reels: each reel references one #39 commerce offer, SKU, variant, pack quantity, commerce seller and price snapshot; reel cards revalidate offer/price/stock before add-to-cart.
- Server-provisioned seller commerce identities and forced RLS seller isolation.
- Secure seller upload replacing arbitrary video URLs:
  - Authenticated server function validates seller/offer ownership, provisioned commerce identity, rights consent, copy, file type, 100 MB size limit, 5–60 second duration, vertical dimensions and SHA-256 checksum format.
  - Database RPC creates an expiring, idempotent upload intent.
  - Server issues a signed upload URL for the private `borvat-reels-private` bucket and stores only a hash of the signed token.
  - Completion verifies the private object exists and size matches, then creates a `quarantined` reel and idempotent transcode/poster/final-moderation jobs.
  - Direct client inserts into `product_reels` are closed.
- Media worker domain:
  - Private storage, transcoder/poster, renderer, captions, voice and music adapter interfaces.
  - Captions/voice/music adapters are disabled without credentials/licensed rights; disabled adapters fail closed.
  - Job claim, stale-lock recovery, idempotent completion, retry backoff and dead-letter state.
  - Final moderation checks private bucket/path, checksum verification, malware scan, rights/music/voice, external contact, approved claims, offer identity, published state, stock and price.
  - Seller flow: quarantine → processing → pending_review/rejected.
  - VIP flow: queued_generation → rendering → pending_review/rejected.
  - Publication remains service-role/admin only and now requires `pending_review`, `ready_for_review`, private media object and no moderation reasons.
- VIP generation:
  - Server function builds exactly introduction, real-use and pre-purchase-question drafts from the approved offer snapshot, each ending «شوف المنتج على بورفات».
  - Database RPC atomically reserves three monthly generations, creates three `queued_generation` reels and three idempotent `vip_render` jobs.
  - Render output goes to private storage and final moderation before `pending_review`; never self-publishes.
- Published private media is exposed only through short-lived signed read URLs after published/sellable checks.
- Visitor events remain engagement only; confirmed sales/returns remain server-only order attribution.
- External social sync remains queued/disabled by default; nothing publishes externally.

## Verification and limits

- Sam verified PR #40 head `0fdfdda` and reviewed evidence of 43/43 Reels RLS checks on isolated local PostgreSQL; he did not repeat that test.
- Binding interpretation: 43/43 proves Reels isolation in that test environment, not actual Supabase database readiness.
- The full historical DB rebuild had 15 failed migrations. Do not generate Supabase types from that rebuild and do not merge on that basis.
- Next DB step is approved staging: apply the Reels migrations to a copy matching the Supabase DB, run `scripts/chain-rebuild/verify-reels-rls.cjs` and `verify-reels-media-rls.cjs`, then check generated-type diff there.
- The media-pipeline migration treats `storage.objects` RLS as owner-managed: it skips `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` when RLS is already enabled (the normal Supabase state, where a non-owner migration role would otherwise fail with 42501), and fails closed if RLS is disabled and the migration role cannot enable it.
- GitHub CI remains separate: jobs were not started because the account is locked due to a billing issue.
- Real transcoding/rendering, malware scanning, captions/voice/music and social adapters still require approved services/credentials and staging proof. Interfaces and fail-closed disabled adapters are included; no external service is claimed working.
- Approved offer/product media source for VIP rendering must be connected server-side before production; client-supplied snapshots are gated by identity, entitlement, final moderation and server offer-state refresh, but are not by themselves production proof.

## Safety

- No checkout, payment, price, stock or existing product behavior is changed.
- No secrets or production data are included.
- Rollback before deployment: drop this branch. After deployment: disable publication/workers, then separately approve dropping additive Reels tables/bucket.
