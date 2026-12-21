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

## Keep the issuer selected when the order was accepted

The owner made delegated invoicing optional. The [test accounting contract](../../../scripts/commerce-integration/lab/billing.mjs) provides two simulated document sources. A merchant may change the option for future orders. Every credit retains the source of the accepted portion. No real mandate, numbering series, tax invoice, payment instruction or charge is created.

The [reader](../../../packages/commerce-server/test-invoicing.mjs) checks the sequence of acknowledged choices against the order creation audit. A merchant can change the option and receive an order in the same millisecond. Only the recorded sequence resolves that tie. A missing reader on a reopened store cannot send a delegated order down a legacy path. The earlier unconfigured checkout retains its original behavior.

Before applying an acknowledgement the service checks the command, single document reference, seller, company, version, currency, merchandise and delivery amounts, and the original issue instant. A free delivery still needs a correct total. The service validates the issuer and any required previous documents again after waiting for a response, inside the application transaction. If an acknowledgement was saved but the application was interrupted, recovery uses the saved command. Discarding the command or selecting a new issuer on retry could duplicate a document.

| Failure reproduced in a synthetic store | Effective check | Replay |
| --- | --- | --- |
| Reader disabled, retrospective assignment, later version swapped during response or missing acknowledgement history | Match the legal seller and exact assignment at acceptance, including sequence ties | `issuer-continuity-before`, `issuer-continuity-a` |
| The separate payment simulator could accept an unscoped provider refund | Require the assigned issuer before submitting and before recording the result | `issuer-refund-before`, `issuer-refund-a` |
| One extra cent, currency mismatch, unconfirmed shipping, additional or unrelated reference, or impossible date | Reject each before moving the portion to invoiced | `issuer-proof-before`, `issuer-proof-a` |
| An altered invoice during receipt, replaced credit, missing or inconsistent application history | Match the archived document to its one command and audit on dependent operations | `issuer-dependent-before`, `issuer-dependent-a` |
| A damaged invoice or credit with apparently correct arithmetic could leave a statement available | Withhold that company's figure in the complete, paged and operator views until reconciliation | `issuer-settlement-red`, `issuer-settlement-a` |
| A disappeared original, wrong company or orphaned command could look like a complete zero | Check the portion state and account for unexplained commands | `company-complete-before`, `company-complete-a`, `resumed-company-basis` |

A historical document with an intact identity but unresolved issue evidence can remain readable while its estimated charge is withheld. A contradictory source assignment blocks the affected register. A credit can block a settlement without adding or removing a counted original. Where tests restore evidence, they restore the known original fixture. An operator must never invent a replacement value.

## One company allowance across two independently authenticated stores

The [optional local reader](../../../packages/commerce-server/test-company-reader.mjs) examines distinct disposable databases. Each still enforces a unique legal company per seller. An operator supplies the complete fixed roster in this exercise. Every overview and export requires a current approved seller session for every member, the same company and one frozen observation time. The reader opens synchronous transactions in a stable order and checks for changes. A competing writer cannot slip between store reads. A suspended seller, missing grant, wrong company, invalid journal or clock disagreement yields no partial total.

The overview contains store counts and costs. A store export includes its own reference and its absolute position within the company's week. Exporting requires the same revision and rechecking the complete set. There is no shared session, live account linking, browser endpoint or new stored ledger. The exercise assumes that the trusted roster is complete. It cannot prove beneficial ownership or independently discover a missing company member. A distributed deployment would need an approved company directory, permissions, per-issuer ordering and a consistent reporting cut-off.

- Six delegated originals at one store and eight at another under the same company give fourteen. The first ten are free. The next four add €0.28. The second shop's export starts at position seven and omits the first shop's references.
- The same six and eight under different legal companies each cost zero. Using the same catalogue or warehouse cannot combine them. An additional merchant-issued original does not consume any allowance. Replaying a command, downloading a CSV or correcting an invoice leaves the delegated count unchanged.
- See the [issued-document tests](../../../tests/commerce-server/issuer-continuity.test.mjs), [company scenarios](../../../tests/commerce-server/issuer-company.test.mjs) and the [tier interpretation](../2026-12-15-receipts/INVOICES.md). These are engineering checks of the proposed pricing only.

## Original issue volume

`issuer-volume-a` ran 1,001 originals through one test seller. The estimated service amount increased from €33.55 at 1,000 to €33.57 at 1,001. One credit left it at €33.57. The next Monday opened with zero. Five complete register reads had a local median of 106.38 ms and wrote no audit entries.

The first 5,000-original attempt stopped before producing an exit result. `resumed-issuer-volume` reran from an empty fixture with temporary files on a memory-backed filesystem. It verified 5,000 original documents across 100 pages and exported all 5,000 rows in 20 batches. Exactly 4,990 rows carried a nonzero price. The total was €113.55 and a different shop saw no documents. At 5,000 the first overview took 1,471.67 ms and the two warm reads took 1.47 and 1.05 ms. These timings describe one local exercise, including its storage choice. They cannot establish production capacity. The [invoice observations](evidence/invoices.json) keep the two runs separate.

## When the issuing system supplies the number

A clean replay of `c3244b9` reached 55 successful warehouse cases and twelve service cases. The compiled exercise stopped at the first merchant invoice (`erp-uploaded-control`). The new continuity check assumed the simulator's document number and a common test clock. ERPNext assigns its own document number. Its command reply also includes the delivery name and the currency, and records the actual UTC time of submission. Neither the order date nor the programmed receipt calendar proves that instant. The [small reproduction](../../../tests/commerce-server/issuer-native.test.mjs) failed with `INVOICE_ROUTE_REQUIRED` before the correction.

- `c3ad7eb` keeps the exact simulator contract. Only the [explicit pair of local test receivers](../../../packages/commerce-server/test-native-documents.mjs) used in the merchant exercise can take the other path. The probe covers the fixed one-SKU, included-delivery fixture. It does not claim support for general ERP installations, shipping tariffs, returns in several rounds or tax handling.
- Both initial execution and lookup corroborate the posted sales order, delivery, original invoice, sign, currency, quantities, amount and company. A credit also needs the matching return against the original delivery and the correct negative invoice. Only the primary number enters the marketplace audit. ERPNext still receives the complete original acknowledgement when validating a credit.
- An absent or contradictory observation leaves an unknown command. The recovery test obtains a corrected observation through lookup. It records three reads and only one issue. A journal digest checks consistency on replay and reopening. It cannot authenticate the database operator.
- The observed UTC time bounds the independent issue time. The order must already exist. The Amsterdam issue week and the statement cutoff are still checked separately. Neither clock moves a parcel's possession date.
- `219470b` adds the pure validator to the extracted test package. The first boot of the archive had detected its absence. The packaging check rejects the native HTTP connector and two-site installer. Neither is required to open the six-shop exercise.

See `erp-contract-before`, `erp-contract-complete`, `erp-fixed-build`, `erp-fixed-rebuild` and the [site observations](evidence/native.json). The focused suite includes the seven new cases within its 95 cases. The 424-case service run includes those tests as well.

## Recheck from a clean restoration

The source fingerprint for `resumed-issuer-volume` matched the first upload at `c3244b9`, including two working files that were pending commit when it began. The later issuer correction affected the validation shared by both examples. To check the revised application, `restored-issuer-volume` started from the clean Git restoration of `a4dbc7a`. The [same command](../../../scripts/commerce-integration/invoice-pages-volume.mjs) used a fresh disposable store with temporary files in memory.

All eight volume checkpoints from 1 to 5,000 had the same counts and cent totals on each of three reads. The export held 5,000 originals in 20 batches and 4,990 nonzero rows. The total reconciled to 11,355 cents. The second seller had zero matching orders. [Both 5,000-row observations](evidence/invoices.json) retain their separate timings. This exercise used the local simulated issuer. The independent posted ERPNext case is recorded above.
