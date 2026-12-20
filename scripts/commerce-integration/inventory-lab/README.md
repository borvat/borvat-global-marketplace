# Inventory review lab

This lab runs entirely in memory. It does not read a Supabase URL or open a database socket. A SHA-256 allowlist in `verify.mjs` pins two reviewed inventory-only SQL inputs and the candidate. The original migration directory is unchanged. The candidate is outside every migration directory. No hosted change is approved or scheduled.

## Replay

From the repository root with Node 24, use an empty private directory outside the repository to install the test tool. The install is separate from the offline test. The app has no new runtime dependency.

```sh
LAB="$(mktemp -d)"
npm install --prefix "$LAB" --ignore-scripts --no-audit --no-fund --save-exact @electric-sql/pglite@0.6.3
PGLITE_PACKAGE_DIR="$LAB/node_modules/@electric-sql/pglite" node --import ./scripts/foundation/no-external-network.mjs --test scripts/commerce-integration/inventory-lab/verify.mjs
node --import ./scripts/foundation/no-external-network.mjs --test tests/commerce-server/inventory*.test.mjs
```

The fixture creates three disposable roles, synthetic companies, a mock identity mapping and a minimal reel table. Only its synthetic service role can bypass row policies to measure effects. The test verifies denial for normal browser roles, cross-company visibility, replays, stock, price, pack and seller identity, missing acknowledgements, expiry, promotion resumption and transaction rollback. Its final case exercises the order store and RPC adapter with a local SQL transport. It cannot certify hosted role configuration, real network concurrency, independent warehouse effects or real payment reconciliation.

## Recovery

- Each order opts into stock enforcement durably. A restart without its adapter blocks new payment. A retry reads the frozen order lines. Never infer units from the product name.
- An acquisition has an operation record before I/O. For ambiguous outcomes, look up the same order and offer key. A mismatched reply cannot supply an ID to release. Terminal responses must match the original quantity, price and identity.
- Cancelling an unpaid combined checkout compensates every confirmed portion. Failed releases remain retryable. The existing manual administrator sweep reports each unsuccessful order and continues through the remaining batch. There is no background job. Never treat a provider intent already pending as an unpaid expiry.
- The configured order adapter requires `order_inventory_v2`. It never falls back to an older RPC after a failure. The direct legacy helper is only for compatibility checks. Keep the environment switch off outside an approved staging exercise.
- The candidate and its synthetic writes roll back together in this lab. For an isolated build rollback, stop new checkouts, drain or reconcile outstanding inventory operations with the matching worker, retain the earlier private test database snapshot and revert the code change in a new commit. Do not clear the enforcement table or remove the adapter to bypass an in-flight order.

Before enabling this path elsewhere, independently verify all dependencies, process concurrency, recovery after timeouts, seller identity revocation, source stock units, financial gates and host permissions. The embedded PostgreSQL engine has a single connection.
