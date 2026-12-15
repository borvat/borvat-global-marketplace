# Native order and document trace

The [clean executable snapshot](evidence/source.json) ran against fresh ERPNext sites with synthetic companies. The shop, WMS and Accounting code produced the references below. Every payment event was simulated. No external settlement, payout, tax calculation, carrier or real stock is represented.

## One order with two sellers

The [two-company run](evidence/native-cycle.json) records order `BVT-TEST-6c60473d-d44a-4c21-86a6-56b319ce0960` at €80.00. Look up a document by its site, company, document type and native reference. The two independent sites both issued the same reference strings. Deduplicating by a bare invoice number would collapse separate sales.

| Test company | Invoice | Receipt entry | Linked credit | Refund entry | Remaining value |
| --- | --- | --- | --- | --- | --- |
| TEST-A | ACC-SINV-2026-00001 · €40 | ACC-PAY-2026-00001 · €40 | ACC-SINV-2026-00002 · −€20 | ACC-PAY-2026-00002 · €20 | €20 |
| TEST-B | ACC-SINV-2026-00001 · €40 | ACC-PAY-2026-00001 · €40 | ACC-SINV-2026-00002 · −€20 | ACC-PAY-2026-00002 · €20 | €20 |

The test also checks the single loyalty authority across channel replays and linked credit events, failed payment and controlled expiry releases, competition for a single unit and recovery after deliberately stopping the local service following a remote commit. The last replay waited 31,000 ms for the prior lease and left one native reservation. The evidence includes stock ledger and journal rows by company.

## Rendered mobile order

The [compiled store](evidence/native-compiled.json) processed one Dutch test purchase of three units at €20.00. An actual Nitro restart kept the order and reservation reference. The order moved through warehouse operations and a simulated payment to a €60.00 invoice and receipt. A buyer then reported one return. Physical receipt moved one unit to quarantine. An independently linked credit and accounting refund entry were both €20.00. Six individual vouchers balance. A change to the customer's request alone produced no stock or credit event.

| Quote | Reserved | Dispatch | Partial return | Accounting |
| --- | --- | --- | --- | --- |
| [Amount](evidence/screens/native-quote.jpg) | [Reference](evidence/screens/native-reserved.jpg) | [Fulfilment](evidence/screens/native-shipment.jpg) | [Buyer notice](evidence/screens/native-partial-return.jpg) | [Documents](evidence/screens/native-documents.jpg) |

## Delivery on four independent single-seller orders

| Destination | Units | Delivery | Invoice | Credit | Inventory movement after return |
| --- | --- | --- | --- | --- | --- |
| Belgium | 1 | Standard, €4.95 | €24.95 | €24.95 | 0 net, one in quarantine |
| Germany | 1 | Express, €7.95 | €27.95 | €24.95 | 0 net, one in quarantine |
| France | 2 | Standard, €4.95 | €44.95 | €20.00 | −1 net |
| Netherlands | 3 | Express, €7.95 | €67.95 | €20.00 | −2 net |

Each test returns one item. A full return includes only the applicable standard service amount in this illustration. €3.00 of express upgrade remains in the German exercise. A partial return leaves delivery unchanged. The document checks repeat the operations and verify the service line, amounts, quarantine, ledger movements and six balanced vouchers for each order. Mixed-seller shipping charges require an approved allocation contract. The free standard-delivery and combined cases are tested on separate paths.

## Conditions still open

The [runner report](evidence/native.json) identifies native dependency revisions, component checks, shutdown, source hashes and diagnostics. The earlier implementation and timeout failures remain in the attempt history. The two databases use one temporary OS environment. Identity isolation at OS level is recorded as blocked. Record-change messages in the MariaDB logs need transaction-level attribution before this workload can be considered for a capacity commitment. These are test fixtures on two specific component versions. Repeat the entire run with approved release candidates before any externally operated pilot.
