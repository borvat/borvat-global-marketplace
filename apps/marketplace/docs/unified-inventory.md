# BORVAT unified inventory MVP

Draft only. The migration in this PR is **not applied**.

The December 20 order adapter also requires the reviewed, isolated
[bound RPC candidate](../../../scripts/commerce-integration/inventory-lab/README.md).
The earlier migration alone cannot enable it. Keep the environment switch
off. The local exercise uses synthetic identities and embedded PostgreSQL.
It gives no authorization or evidence for hosted activation.

One server-owned snapshot per offer/variant (`offer_inventory_snapshots`)
carries price, on-hand quantity, reserved quantity, low-stock threshold and
publication state. Product, reel and cart surfaces apply the same public
snapshot when one exists, so price and availability cannot diverge between
them.

- Reservations are created, committed and released only by the order
  server (service-role-only SQL functions; browser, buyer and seller
  clients cannot call them, and adding to cart does not reserve). The
  commerce order server (`packages/commerce-server`) is wired to them:
  `reserveOrder` holds every line before any native reservation, commits
  the holds once every portion is confirmed reserved, and releases them
  (restocking committed holds) on native rejection, unpaid cancellation,
  payment failure, or reservation expiry — all of which funnel through
  `cancelUnpaid`/`expireUnpaid`. Reservation IDs are recorded in the
  order database so retries and restarts converge. The bridge is enabled
  only with `BORVAT_INVENTORY_RESERVATIONS=supabase` plus
  `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` on the server (staging,
  only after separate approval and verification of all dependencies).
  Invalid settings fail closed at startup. Missing or inconsistent receipts
  prevent payment. The underlying functions
  lock the snapshot row in SQL, expire stale holds, check the expected
  price and available quantity, and are idempotent per order. Concurrent
  orders cannot oversell the last unit: the first reserves it, the second
  sees zero available. A hold that is still marked active but past its
  expiry can never commit; the order server must re-reserve.
- Reel promotion pauses automatically when the linked offer is unpublished,
  out of available stock, or priced differently from the reel snapshot. It
  resumes automatically when the offer is sellable at the reel price again.
  Pause/resume is recorded in `reel_promotion_pauses`.
- Low-stock and out-of-stock records are written to
  `offer_inventory_alerts` for the owning seller.
- Sellers can read only their own snapshots, reservations, alerts and
  promotion pauses. Direct table writes are revoked; mutations go through
  seller-isolated functions. Reserved quantity is server-maintained.

Before launch: apply the migration on staging only, regenerate Supabase
types, seed two fake sellers, enable the order-server bridge there, and
prove the wired reserve/commit/release path, reservation oversell
protection, promotion pause/resume and seller isolation there. That
staging proof is still **غير مثبت**; no migration has been applied.
