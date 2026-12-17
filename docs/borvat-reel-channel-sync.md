# BORVAT reel channel sync (dry-run MVP)

Approved, published, sellable reels enqueue one `reel_sync_jobs` row per
channel (Facebook, Instagram, YouTube, TikTok) with a tracking code and
product URL. Enqueue, claim, complete and fail are service-role RPCs;
sellers can only read their own jobs (existing RLS).

The worker (`apps/marketplace/scripts/reel-channel-sync-worker.mjs`) is
dry-run only. It builds the exact channel payload, completes the job as
`dry_run`, and never calls a channel API. Any
`BORVAT_REEL_SYNC_MODE` other than `dry-run` fails closed.

Channel credential environment names are placeholders for a future,
separately approved publish step. Values stay server-only, are never
stored in the database, and are not read by the dry-run worker beyond a
configured/not-configured boolean.

Retries use exponential backoff up to `max_attempts`, then `dead`.
A reel that stops being approved before claim is `skipped`.
