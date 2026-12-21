# Receipt, return and settlement evidence

All examples use invented orders, local authorities and test clocks. The [command ledger](evidence/commands.json) identifies the working revision for each observation. The [earlier receipt review](../2026-12-15-receipts/REPORT.md) remains the reference for original behavior. A forecast authorizes no payment. A carrier observation authorizes no refund.

## One order can have two clocks

The receipt event for each parcel belongs to the Amsterdam calendar week in which the customer took possession. The estimate uses the second Wednesday after that Sunday. An order date, shipping date, drop at a pickup point or a channel's generic delivery status cannot start the period. Sunday 6 December 2026 therefore gives Wednesday 16 December. A parcel collected on Monday 7 December gives 23 December.

An open return ticket can affect an earlier or later receipt week. The debit in the reserve model reduces available proceeds of the same shop even when the order was paid previously. A ticket without hand-in or a review condition releases after 20 local calendar days. Proof of hand-in, receipt, a dispute or a conflicting observation must be reconciled separately. A credit or warehouse decision has its own required evidence.

Two reproducible examples make the distinction visible.

- The connected test desk accepts `--statement-pages`. Its 112-order exercise shows €100 due on the 16th, less €50 held against an earlier order, then €450 scheduled for the 23rd. Another €10 waits for the customer to take possession. A returned order outside page one can still change page one. The independent shop is empty.
- In the offline Noord & Co workbench, four receipts in the week ending on the 6th yield €155.35 less €15.54 illustrative commission and €105.35 held. The original date remains the 16th. The unpaid €34.46 plus €265.66 due on the 23rd yields a €300.12 forecast on the 23rd. Another €72.36 is later. Releasing €24.95 leaves €80.40 held on the expiry date. The sibling rehearsal keeps its own €114.35 held. The separate weekly CSV contains 18 columns with an observation time, receipt week and original day. A forecast day requires a positive outstanding amount. The export has no order or buyer details. The audit export is distinct.

The reconciler compares the offsets with and without open holds after actual credits and payments. The client also checks the limit per order. A one-cent overdraw used to be hidden by plausible weekly totals (`statement-order-before`). Missing or conflicting evidence now suppresses an estimate. See `hold-engine-a`, `wallet-engine-b`, `wallet-ui-b-*` and `wallet-app-b-pages`.

## Return evidence and partial orders

A shared order is split at the authorized seller and company before consulting history. Each portion has a stable, opaque return reference. Older single-shop references remain valid. An old ambiguous reference on a joined order requires review. A problem in another shop's portion cannot change this one's accepted return. Independent operator review first verifies the role and then narrows to the intended portion. The projection omits unrelated checkout fields. See `joined-tests` and `joined-service`.

Existing evidence must remain readable after disabling the writer or reopening a local workspace. History includes prior timely withdrawals, matched earlier hand-ins and exact packs, scope and round. The controls reproduced a vanished reserve after a restart. Further tests exercised updates, deletion and SQLite replacement of an existing row. Insert guards cover conflicting unique keys as well. See `handin-old-red`, `handin-b`, `carrier-history-red` and `carrier-history-a`.

There are two distinct local observations.

1. For a manual hand-in, enter the number of sold packs. Blank, zero, decimal, exponent, short or excess quantities do not reach the simulated seller action. A server check still enforces the complete quantity and prior proof. A prior round remains visible as a dated, attributed record. Receipt alone never creates a credit.
2. With the optional test carrier, an independent operator binds the exact return round, order, owner, article, quantity and time. Only a separate, signed, time-limited test callback with an opaque ticket can add the carrier observation. The handler rejects browser credentials, unsupported encodings, oversized or noncanonical messages and mismatched clocks. A repeated event is idempotent. Merely registering the ticket cannot extend the reserve. A correction that contradicts the delivery enters review.

In the sample `--return-carrier` rehearsal the return is registered on 10 December, handed in on the 11th and reported on the 14th. The €50 reserve persists. With `--return-delay` a report on the 30th requires review. An independent warehouse receipt can then resolve the uncertainty. The regular merchant rehearsal still permits manual observation. These are separate test inputs. See `return-callback-b` and `return-count-a-timely` / `return-count-a-late` for the two browser paths across the five languages, review and correction.

## Complete statements without reloading every order

The old seller overview still limits reads to 2,000 orders. A new endpoint is scoped to an enabled test merchant session with an explicit workspace. The client requests it only when the server advertises the capability. Each open, page and finish request rechecks identity. The ordered content, header, counts and owner must match the initial revision. The client accepts only contiguous, complete pages and verifies the digest before publishing any amount. An earlier reading can be reused only for that same validated response, session and scope.

The server retains one bounded result for the most recent seller and company. It checks both local changes and the database version for other connections, plus transfer and proof inputs. Reuse stops for changes of Amsterdam date, expiry of a hold or a due review. Pages cover at most 100 records. The whole observation has independent limits of 5,000 orders, 25,000 detail records and 10 MiB. This is a bounded local SQLite design. It does not claim general distributed cache coherence.

The read-only transaction extracts only the seller's fields. Consultations need an indicator of referral, without the original customer text. Shipment and carrier histories are fetched in bounded sets while preserving chronological validation per order. A disabled document reader with persisted assignments still requires review. On a missing page, an expired revision or withdrawal of access, the UI hides forecast and export and offers an explicit retry. The desk retains a same-shop draft across a refresh. It refreshes when visible, reconnected and on a timer. See `statement-select-a`, `statement-issuer-a`, `statement-batch-a` and `statement-panel-pages`.

| Local exercise | Control | Bounded reader |
| --- | --- | --- |
| 150 orders, alternating warm runs, four per reader | 2,254 SQL executions and 2,105 compilations | 31 executions and 24 compilations |
| Elapsed time in those runs | 171.89–199.74 ms | 17.51–36.74 ms |
| 5,000 orders, complete paged result before and after grouped reads | 5,936.92 ms | 909.98 ms |
| Same content transfer | 942,237 bytes | 942,237 bytes, 51 pages, maximum response 18,813 bytes |

`statement-cost-a` preserves the per-run observations, equality check and zero writes. `statement-volume-a` and `statement-volume-b` used the paged path. The earlier unpaged control cannot process 5,000 orders. In the latter run the first page took 862.55 ms. Three unchanged refreshes were 193 bytes each. The oldest return still held €34.90 and €31.90 at a collection point was excluded. Order 5,001 required review. These measurements depend on a particular local machine and synthetic distribution. They establish neither a service target nor a field performance claim.
