# Store report lab

Run only in the disposable test environment with the existing marketplace dependencies, Node 24 and a separate, verified copy of `@electric-sql/pglite@0.6.3`. From the repository root, set `PGLITE_PACKAGE_DIR` to the package directory.

```sh
node --import ./scripts/foundation/no-external-network.mjs \
  --import ./apps/marketplace/node_modules/tsx/dist/loader.mjs \
  --test scripts/commerce-integration/store-lab/verify.mjs
```

The harness only creates an in-memory engine. It checks hashes for the reviewed statements, uses fresh artificial companies and deletes the engine on close. It accepts no server or data path. The historical functions run against a minimal, purpose-built schema. Their behavior is a control for this dataset, not a finding about a hosted database. Never replay the original migrations wholesale.

A SKU with 15 sellable units at two locations and eight remaining reservations has seven free units. The previous location report repeats the eight on both rows. A newer price can start tomorrow, and a publication can belong to a different shop. The old catalogue control illustrates both cases.

`seller-store-facts-v1.sql` is a **review proposal outside the migration directory**. It is not installed. The function binds an authenticated member to a company, store, requested destination and ordered page of 1–24 distinct SKUs. A single active price in EUR is observed at the statement time, with an exclusive end. The tax classification uses the destination calendar date. A matching active shipping configuration with seven schedule rows is informational. It does not predict arrival, coverage, capacity, stock or charges. A direct publication applies only to one unambiguous single-unit SKU listing with both permissions. It does not imply a live offer. The client also checks account, scope, order and values. Missing evidence stays unavailable.

Production review would need to validate table ownership, the function owner's limited visibility under forced RLS, exact grants, destination rules, versions, duplicate intervals, plan and index cost, and rollback with the target schema. Do not turn off RLS, issue elevated browser credentials or use this report for checkout, tax assessment, replenishment writes or booking stock. The test verifies a transactional rollback and role boundaries with synthetic helpers only.
