# BORVAT Reels MVP

Base: PR #39 head `feature/borvat-signature` at `a6080c0b8dc862e728c7d49c2953e4c8fee41c83`.
Branch: `feature/borvat-reels`.
PR target: `feature/borvat-signature` (not `main`).

## Included

- Additive Supabase migration for server-provisioned seller commerce identities, VIP entitlements, product reels, tracking events, external sync jobs and server-only sales attribution, with forced RLS and seller isolation.
- Typed domain rules for ownership, moderation/rights, stock/price visibility, ranking, VIP entitlement and tracking.
- Seller upload surface at `/seller/reels`, filtered to offers whose commerce seller identity was provisioned for the authenticated seller by the server.
- Public Reels feed at `/reels`; every card is bound to one commerce offer and can add that offer to the same cart after price/stock/variant revalidation.
- Product-page embed for the legacy product page, using the same offer-bound reel card.
- VIP generation planner producing introduction, real-use and pre-purchase-question drafts from approved product data only, each ending with «شوف المنتج على بورفات».
- External sync queue builder for Facebook, Instagram, YouTube and TikTok with per-channel tracking URLs. Adapters are disabled by default; nothing publishes externally.
- Unit tests for seller isolation, moderation, stock/price stop, VIP entitlement, tracking/ranking and sync safety.
- Disposable-database RLS verification harness at `scripts/chain-rebuild/verify-reels-rls.cjs`.

## Server-owned decisions

- Seller upload always enters `pending_review`; sellers cannot self-publish.
- Publication is decided only by service role or an authorized admin claim through `decide_product_reel`.
- Public RLS reads require published status plus server-maintained offer state: published offer, stock above zero, current price equal to the snapshot, and a recorded state check.
- Commerce sync maintains offer state through `refresh_product_reel_offer_state` (service role/admin only).
- Visitor events are limited to view, complete, product click and add-to-cart. Confirmed sales/returns are written only by server order reconciliation into `reel_order_attributions`.
- VIP-generated inserts require an active VIP entitlement with remaining monthly generation capacity.

## Not included / unproven

- No real video rendering worker yet: VIP drafts enter `queued_generation`; a worker must render, moderate final media, store it, then submit it for server review.
- No storage upload pipeline yet: seller MVP accepts a vertical video URL; production should use signed uploads, transcoding, poster extraction and malware/content scanning.
- No live social publishing: channel accounts, permissions, rights review and adapter credentials require Sam approval.
- Supabase generated types must be regenerated after applying the migration; repository code currently isolates the untyped client behind `db`.
- Disposable PostgreSQL 19.0 RLS verification passed 43/43 with fake sellers on 2026-12-17. The full historical chain still had 15 pre-existing migration failures and 1 documented production-data skip out of 133 files, so this is Reels RLS proof on the rebuilt disposable schema, not proof that the entire historical chain rebuilds cleanly or that production is ready.

## Safety

- No checkout, payment, price, stock or existing product behavior is changed.
- Seller insert requires a server-provisioned commerce identity; sync jobs, VIP entitlements, commerce identities and sales attribution have no client write policies.
- Rollback is removing the new routes/components/lib/migration before deployment, or disabling reel publication and dropping the additive tables in a separately approved migration after deployment.
