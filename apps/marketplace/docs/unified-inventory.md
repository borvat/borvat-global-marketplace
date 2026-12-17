# BORVAT unified inventory MVP

Draft only. The migration in this PR is **not applied**.

One server-owned snapshot per offer/variant (`offer_inventory_snapshots`)
carries price, on-hand quantity, reserved quantity, low-stock threshold and
publication state. Product, reel and cart surfaces apply the same public
snapshot when one exists, so price and availability cannot diverge between
them.

- Reservations lock the snapshot row in SQL, expire stale holds, check the
  expected price and available quantity, and are idempotent on the caller
  key. Concurrent buyers cannot oversell the last units.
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
types, seed two fake sellers, and prove reservation oversell protection,
promotion pause/resume and seller isolation there.
