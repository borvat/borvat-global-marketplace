# Assigned channel shipping status

**Only for isolated review.** This candidate runs inside a new PostgreSQL 17 cluster on a private Unix socket. It has no production migration, connection string, external account, worker call, real delivery, customer data or financial effect. Keep it outside the migration directory.

## Control and decision

The original order and shipment scripts explicitly grant read access on eight tables to authenticated company members. In the reviewed excerpts, an active member lacking `orders.read` could count a synthetic marker in all eight fields below. A suspended member could not. The test only returns counts. This establishes behavior under the reconstructed grants and policies. It cannot establish the configuration, access history or any disclosure at a hosted installation.

| Source family | Controlled marker fields |
| --- | --- |
| `channel_orders` and `channel_order_inbox` | `buyer_email` and `raw_payload` |
| `channel_order_lines` and `channel_order_events` | `exception_reason` and `payload` |
| `channel_shipments` and `channel_shipment_events` | `last_error` and `metadata` |
| `shipment_outbox_events` and `shipment_outbox_dead_letters` | `payload` and `last_error` |

Masking an address in React would leave those permissions intact. The candidate revokes direct reads by web roles on those eight sources, leaves the separate worker grants intact and rejects residual inherited reads. Its stable, fixed-search-path function runs as a dedicated non-login role with row security and selected columns. That role lacks read access to every marker column. It cannot operate the queue or allocate a channel. The only application routine returns a closed response shape of typed order-line status, internal references, quantities ordered, timestamps and, with separate permission, matched codes.

A channel is independent of every BORVAT shop. The imported `channel_accounts_external_no_store_ck` rule rejects a shop on an external account. The application therefore requires an explicit company and separately assigned account. Numbers identify private slots for the current member. They are never external account names or shared merchant identifiers. An approved roster process is still required to assign and communicate them. Access requires a matching authenticated actor, seller role, active membership, `orders.read`, `channels.read` and an unexpired assignment to an active bol account in read-only import or active mode. This read makes no assertion about connection health, sync completeness or live mode. Other modes stay hidden.

Each call rechecks access. Even the directory has a display deadline of at most 60 seconds and no later than its earliest listed expiry. The deadline bounds how long a compliant view keeps previously returned data on screen. It cannot revoke bytes already delivered. An unexpected roster change invalidates a prior revision. One snapshot checks every order-line parent before filtering, including other lines within the account. A digest over the safe projection, actor, company, permissions, slots, account and GTIN prevents mixing pages across changes. Each response carries at most 24 lines. Above 5,000 the read refuses every filter until a larger reviewed read model exists. This is a trial size limit.

`catalog.read` is necessary to filter or receive codes. Preserve validated source strings with leading zeroes only when all matching GS1 forms identify one SKU belonging to that company and line. A blank or ambiguous value cannot trigger stock work. A unit count represents quantity ordered. A channel confirmation is distinct from a delivery report. Neither proves buyer possession of a particular parcel for BORVAT. No contact, tracking link, raw exception, carrier charge, balance, ticket or settlement is returned.

## Rehearse and restore

Review the complete file digests and selected line ranges in [inputs.mjs](inputs.mjs). The fixture creates minimal referenced relations, local test roles and test identity claims. Do not execute whole migration files. Supply a non-root PostgreSQL 17 binary directory and private short scratch path, without database credentials or hosted settings. Use the existing pinned marketplace dependencies and Node 24 from the repository root.

```sh
node --import ./scripts/foundation/no-external-network.mjs --test --test-concurrency=1 \
  scripts/commerce-integration/dispatch-lab/control.mjs \
  scripts/commerce-integration/dispatch-lab/verify.mjs
```

The runner requires `BORVAT_TEST_PG_BIN` and `BORVAT_TEST_TEMP`. It uses no existing data directory. It verifies the local-only guard, rolls back a complete installation, checks that the original grants and rows are restored and the new routine is absent, then checks the same after a simulated inherited column grant aborts installation. It validates separate assignments, role withdrawal, suspended membership, changed pages, expiration, malformed parent references, ambiguous GTINs and contradictory shipment histories. The cluster is stopped and removed by its creator. Revert the focused commits to remove this trial.

## Remaining release work

Preserve the deployed access history before investigating a real incident. A separately authorized review must check all effective grants, views, function owners, inheritance, replication, logs, backups, audit and import tables and downstream copies. The exercise only addresses the listed direct grants. It does not assess other catalogue, warehouse, channel, identity or administrative reads. Review grants to actual integrations before changing any rights. Plan restoration, least privilege for workers, purpose limitation, retention, private roster governance, independent approval, legal review and a trial on a non-production environment under that authority. No conclusion about a live breach or approval to deploy follows.

## Seller client

Run `cd apps/marketplace` followed by `node --import ../../scripts/foundation/no-external-network.mjs --import tsx --test scripts/dispatch-lab.test.mjs` with the same two PostgreSQL paths. A synthetic identity and transport exercise real SDK serialization and the local function. The client validates exact shapes, one selected actor, company, assigned slot, ordered groups, overlap, full page sizes, normalized barcodes, server and elapsed display limits, and identity after each read. A changed revision or malformed row invalidates the response. A narrowed page is never used as an unfiltered count. Checks concern a snapshot of the local imports only.
