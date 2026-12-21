# Inventory review lab

Both local engines use the SHA-256 allowlist in `inputs.mjs`. It pins two reviewed inventory-only SQL inputs and the candidate. The original migration directory is unchanged. The candidate is outside every migration directory. No hosted change is approved or scheduled.

## Replay

From the repository root with Node 24, use an empty private directory outside the repository to install the test tool. The install is separate from the offline test. The app has no new runtime dependency.

```sh
LAB="$(mktemp -d)"
npm install --prefix "$LAB" --ignore-scripts --no-audit --no-fund --save-exact @electric-sql/pglite@0.6.3
PGLITE_PACKAGE_DIR="$LAB/node_modules/@electric-sql/pglite" node --import ./scripts/foundation/no-external-network.mjs --test scripts/commerce-integration/inventory-lab/verify.mjs
node --import ./scripts/foundation/no-external-network.mjs --test tests/commerce-server/inventory*.test.mjs
```

The fixture creates three disposable roles, synthetic companies, a mock identity mapping and a minimal reel table. Only its synthetic service role can bypass row policies to measure effects. The test verifies denial for normal browser roles, cross-company visibility, replays, stock, price, pack and seller identity, missing acknowledgements, expiry, promotion resumption and transaction rollback. Its final case exercises the order store and RPC adapter with a local SQL transport. It cannot certify hosted role configuration, real network concurrency, independent warehouse effects or real payment reconciliation.

### Independent PostgreSQL connections

The embedded engine has one connection. For contention, use the existing marketplace dependencies, a local non-root account and a PostgreSQL 17 distribution with `initdb`, `postgres` and `pg_ctl`. Use the private socket harness with no inherited database settings. It creates a new cluster for each test in a short private directory and checks that TCP listening is off. It stops that cluster before removing its own directory. Point the first variable at the directory containing the three executables.

```sh
export BORVAT_TEST_PG_BIN=/usr/lib/postgresql/17/bin
export BORVAT_TEST_TEMP="$(mktemp -d)"
node --import ./scripts/foundation/no-external-network.mjs --test --test-concurrency=1 scripts/commerce-integration/inventory-lab/contention.mjs
```

`pg_blocking_pids` must show one backend waiting on the other. The expiry tests place the deadline between the observed waiter's start time and release of its lock. They check units and promotion status afterwards. Other cases disconnect a writer, contend for the last packs while another shop sells the same SKU, serialize revocation with confirmation and reopen the same local order file with an independent worker. The two-shop tests exercise the order service, the real inventory adapter and the SQL functions. Their transport, warehouse and payment provider are synthetic.

## Recovery

- Each order opts into stock enforcement durably. A restart without its adapter blocks new payment. A retry reads the frozen order lines. Never infer units from the product name.
- Lock the order and offer pair before the offer, receipt and seller link. Re-evaluate the deadline on the database clock after waiting. Replays preserve the original deadline. A stale active hold is expired under lock. A new request for the same key can then obtain a fresh receipt. Only a matching receipt can be released. Binding changes are blocked while active or committed quantities could still need reversal. Use a different offer ID for a different pack.
- A temporary release allows retry. A final cancellation closes every attempted key at the stock service before releasing the corresponding quantity. Closure may arrive before the first reservation. Its response must confirm the complete line even when no hold exists. A reply lost after a close is tracked separately from the release. Another worker can finish that close without restoring an already released quantity again.
- The candidate adds a private key table, a binding trigger and a versioned order function. The table stores the eight frozen stock fields and the closure time. There are no direct grants to browser or service roles. Browser and order identities in this lab are synthetic. Old keys cannot be silently adopted. Existing receipts would require an explicit drain or independently reconciled transition before any switch.
- An acquisition has an operation record before I/O. For ambiguous outcomes, look up the same order and offer key. A mismatched reply cannot supply an ID to release. Terminal responses must match the original quantity, price and identity.
- Cancelling an unpaid combined checkout compensates every confirmed portion. Failed releases remain retryable. The existing manual administrator sweep reports each unsuccessful order and continues through the remaining batch. There is no background job. Never treat a provider intent already pending as an unpaid expiry.
- The configured order adapter requires `order_inventory_v2`. It never falls back to an older RPC after a failure. The direct legacy helper is only for compatibility checks. Keep the environment switch off outside an approved staging exercise.
- The candidate and its synthetic writes roll back together in this lab. For an isolated build rollback, stop new checkouts, drain or reconcile outstanding inventory operations with the matching worker, retain the earlier private test database snapshot and revert the code change in a new commit. Do not clear the enforcement table or remove the adapter to bypass an in-flight order.

Before enabling this path elsewhere, independently verify all dependencies, host grants, retention for the private keys, legacy RPC isolation, seller and deletion lifecycles, long-lived commitments, production topology, stock reconciliation and financial gates. The guard prevents rebinding a committed offer indefinitely while the original ledger keeps its committed status. The candidate has no archival transition. Expiry is processed on access or by the explicit manual sweep. This review cannot establish automatic recovery or a deployment decision.
