# A weekly register past 2,000 orders

15 December 2026 · [Review](REPORT.md) · [Test instructions](REPLAY.md) · [Raw observations](evidence/register.json) · [Earlier financial study](../2026-12-15-receipts/INVOICES.md)

## What changes for a merchant

A company using delegated invoicing can find an older order, invoice or credit without opening the whole register. It can go to a page, see chargeable originals only, inspect the position of an original in its issue week, and stop an export. Filters do not move a document into a cheaper or more expensive band. A CSV always reconciles a complete eligible week. The dedicated merchant and support previews retain their embedded examples.

Only a proven first issuance of a delegated original counts. A download, credit, retry, reversal of a sale or seller-managed document adds no issuance fee. The opt-in quote is grouped by legal issuer and issue week in Europe/Amsterdam. Preserve the distinction from a buyer's possession of an individual parcel, which determines the settlement week. A handover on Sunday 6 December 2026 belongs to the week that pays on Wednesday 16 December under the pilot rule. An original issued on Monday 7 December consumes its own new week's allowance.

| Weekly positions | Cents for each new original | Cumulative at upper bound |
| --- | ---: | ---: |
| 1–10 | 0 | €0.00 |
| 11–25 | 7 | €1.05 |
| 26–125 | 5 | €6.05 |
| 126–250 | 4 | €11.05 |
| 251–1,000 | 3 | €33.55 |
| 1,001 onwards | 2 | €113.55 at 5,000 |

These progressive thresholds interpret the figures as cumulative counts including the ten free documents. They are a working proposal. No later tier reprices an earlier invoice. No company was enrolled. No legal document, receivable, collection, tax treatment or settlement debit was created.

## Failure and measurement

An earlier guard rejected a history above 2,000 seller portions. The before and after runs each create orders through the test service, capture simulated payments and issue synthetic documents. They call the HTTP handler in memory. All amounts were checked against predetermined cents. These numbers include neither a real provider nor transit over a network.

| One company's originals | Earlier response | Repeated check with pages | Weekly quote |
| ---: | --- | --- | ---: |
| 1,001 | 1,001 rows, 278,507 bytes | First 50, 14,294 bytes | €33.57 |
| 2,000 | 2,000 rows, 556,229 bytes | First 50, 14,294 bytes | €53.55 |
| 2,001 | HTTP 409 three times | First 50, 14,294 bytes | €53.57 |
| 5,000 | Outside earlier test | First 50, 14,295 bytes | €113.55 |

The second 5,000-document trial took 525.35 ms to prepare its first overview. The next two views took 0.96 and 0.73 ms with the private projection available. The [exercise](../../../scripts/commerce-integration/invoice-pages-volume.mjs) compared every order ID on all 100 pages in reverse order, found one result for the oldest order, checked the last chargeable page and verified a 5,000-line export from 20 batches plus one header. A second seller saw zero. The test-specific CSV contained 653,978 bytes. Timing in a shared container is illustrative. Neither the warm times nor the arithmetic limit of one million weekly positions establish real capacity.

## How it stays consistent

* [The test server](../../../packages/commerce-server/invoice-pages.mjs) authenticates every read in a transaction. The first 50 orders travel with the overview. At 51 or more, the client can ask for pages of 50 or batches of 250 export rows. Only an allowed action, an aligned offset and the fields prescribed for that action are accepted. There is no client-supplied shop scope.
* A SHA-256 revision covers that seller's overview and all register rows. It grants no access. One in-memory projection is reusable in that lab while the seller, company, week and database counters agree and time has not gone backwards. It is discarded on change. Rebuilding after unrelated activity need not invalidate an identical private revision. A stale page fails with a conflict.
* Missing issue evidence withholds the estimate. The week is validated across page boundaries. The export path collects only invoice reference, original ordinal and rate, checks the complete result and stops before saving if a batch fails, a revision changes or the seller switches. An interrupted or cancelled attempt never releases a partial download.
* [Boundary tests](../../../tests/commerce-server/invoice-pages.test.mjs) include a hidden row losing evidence, two sessions, another SQLite connection and the Amsterdam week boundary. Browser tests in three engines exercised 263 originals, a €11.44 total, cancellation, a company switch and a complete export in five interface languages.

## Operational limit

Pagination bounds a response. The private laboratory still checks the full journal and builds an ordered view on a cold read. A write-heavy shop can repeatedly invalidate that work. The browser also assembles the CSV before offering it. For a real service use a durable company-scoped statement projection, versioned exports, reconciliation for late events, retention limits, multi-tenant load tests and an accountant-approved contract. The rollback is to restore the previous matched client and test server together on fresh synthetic state. The earlier guard would still apply there. No database migration or production worker is involved.
