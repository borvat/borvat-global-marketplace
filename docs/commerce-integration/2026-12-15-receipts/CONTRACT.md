# Local parcel receipt contract

[Decision BOR-DEC-165](../../../apps/marketplace/docs/BORVAT_DECISION_LOG_V1.md) · [Test adapter](../../../packages/commerce-server/test-carrier.mjs) · [Transport](../../../packages/commerce-server/http.mjs) · [Negative and recovery cases](../../../tests/commerce-server/carrier.test.mjs)

## Boundaries

| Concern | Authority in the exercise | Out of scope |
| --- | --- | --- |
| Product, seller, buyer order and parcels | Marketplace order and confirmed portion. The receiver must support the versioned test shipment contract. | Importing an owner, value or order from a carrier message |
| Reservation, stock movement and physical return | The chosen warehouse writer for that company. The team archive simulates it. The native run uses new ERPNext test sites. | Any stock change by a scan handler or payout calculation |
| Customer possession | Accepted home handover or collection following point arrival. A separate authority must approve a signed correction. | Carrier selection, real delivery, consent to retain proof images or a legal evidentiary standard |
| Documents and money | Each order keeps its original issuer. The local statement projects measured and simulated events in integer cents. | Cash movement, VAT certification, enforcing a cutoff or producing a legal invoice |

There are two distinct test paths. The original guided progress simulator still serves manual training parcels. Once a signed event enters the carrier path for a parcel, manual steps cannot complete or overwrite that evidence. The two paths, key generation, local identities and synthetic payment profiles must remain outside a real receiver.

## Inbound delivery

The exercise exposes `POST /api/commerce/test-carrier` only on the matching loopback origin, with an explicit merchant lab, simulated bank, test capture and the injected `test-carrier-v1` port. A missing port returns 404. The fixture further requires separate checkout, a test mailbox and test terms. It binds a random 32-byte in-memory signing key to an approved shop and legal company. The [fixture client](../../../scripts/commerce-integration/lab/carrier.mjs) constructs reports. No key is placed in a web page.

1. Require `application/json` without a query string, browser origin, cookie, Fetch Metadata site header or content encoding. Reject bodies beyond 512 bytes, including streamed input. Reject noncanonical JSON, unknown properties and duplicate keys.
2. The header `x-borvat-test-signature` carries `v1.keyId.sentAt.mac`. The hexadecimal HMAC-SHA256 covers the contract name, key id and transport timestamp separated by LF, one final LF and the exact message bytes. The local harness allows a five-minute transport skew. Retry an old physical event with a fresh transport timestamp.
3. Canonical field order is `event` (32 lowercase hex characters), `parcel` (test identifier), `kind`, `occurredAt` (positive integer milliseconds) and, only for a correction, `corrects`. The server records `reported` from its own clock. A later dispatch version can have a different publication time when a missing scan arrives.
4. Bind the parcel to the approved seller, company, existing order and current shipment history. The sender supplies no address, photo, customer identity, amount or editable legal issuer. The synthetic database records only the accepted event and the resulting links. It does not retain a reusable signing key, signature or raw request body.
5. The transaction inserts the observation, then applies it or leaves it waiting. Its effect and audit entries commit together. The identity is seller plus event. An identical retry reports its current state, including after reopening the database with the same test bindings. A changed payload reusing that identity produces a conflict without changing the order.

| Event | Preconditions | Outcome |
| --- | --- | --- |
| `home` | Out for delivery or redelivery, physical time in sequence | Delivered |
| `ready` | Out for delivery | Pickup only. A matching earlier report of collection is applied after it in the same transaction. |
| `collection` | Matching point arrival with an earlier or equal physical time | Delivered. If reported before arrival it remains waiting. |
| `correction` | Reference to the effective signed delivery, new instant after or equal to the prior physical step, no incompatible buyer confirmation, no open revision | Review. Original evidence and the old week remain available. No new payable estimate during review. |

`401` rejects an unknown, expired or changed signature. `403` rejects browser transport or a forbidden action. `404` covers unbound scope. `409` covers stale evidence or reuse with different content. `413` covers an oversized body. `422` covers invalid event content. The handler returns only the error code on rejection. A rejected body never appears in the audit.

## Review and recovery

- The existing admin queue includes at most 50 pending proposals at a time. It omits suspended shops. Read the shop, order, parcel, proposed and previous instants, report time and both due dates. The [reader](../../../apps/marketplace/src/lib/commercial/receipt-review.ts) validates the queue against the blocked shop summary and recalculates both dates.
- The authenticated same-origin operation `POST /api/commerce/admin/test-receipt-review` accepts only a positive integer `scan` and the verdict `approve` or `keep`. A merchant cannot decide, an administrator bound to that seller cannot decide and no operator can type a date. The transaction checks the source again. Another decision for the same scan cannot replace it. A retry by the same reviewer with the same verdict is inert.
- The [append-only evidence](../../../packages/commerce-server/carrier-evidence.mjs) retains each proposed event, its application and every independent decision. Update and delete triggers guard against accidental edits in these three new tables. A database owner could still alter the schema. This is a local audit trail, with no external attestation or immutable backup.
- The seller, tracking display and existing product review read the effective time. A second correction must cite the latest accepted event. The previous bank observations, credits and original hold clocks survive. A proposal after an expired ticket cannot re-open that hold. A later actual hand-in is distinct evidence.
- The merchant's projection can pause at shop level. This conservative exercise may hide unrelated proceeds until review. Measure affected value and review duration. Any real funds policy requires separate approval. An interrupted or uncertain response leads the operator to reload instead of issuing another decision.

## Before onboarding a carrier

Obtain a documented contract per service and market for delivery to the intended recipient or a permitted third party, lockers, pickup, unclaimed parcels, loss, corrections, hand-ins and disputes. Confirm identifier uniqueness, event ordering, offset and precision, replay and batch reconciliation, key custody and rotation, delivery guarantees, storage periods, failure recovery and minimum proof. Test with an authorized provider sandbox and independent credentials before mapping any status to possession. These local messages cannot be forwarded to a provider.

Stop the fixture to discard its temporary databases. To review a software rollback, use an independent checkout of `6b4c56979b5c703bf1748e89e03d4c7b926b6c9d` and fresh fixtures. Keep the approved mandate and the engineering record. Do not mix an earlier reader with an exercise database containing signed corrections.
