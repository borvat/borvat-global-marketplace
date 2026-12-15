# BORVAT · seller and buyer review, 15 December 2026

[Start the exercise](RUNBOOK.md) · [Invoice pricing](INVOICES.md) · [Conversations](SUPPORT.md) · [Receipt contract](CONTRACT.md) · [Consumer safeguards](BUYER.md) · [Warehouse and accounting](NATIVE.md)

**Decision for this review.** Retain a voluntary, weekly invoice-service estimate. Let a merchant follow each cent back to an original and compare one more issue without changing a document. Keep billing disabled. The owner supplied the prices and the ten free originals. The team exercise treats the ten as part of the first 25, applies each price to its interval only and groups by legal seller. With 20 originals the illustration is €0.70 before any applicable VAT. The customer never receives this estimate.

**Scope.** The [owner's mandate](../../engineering/BORVAT-Mandate-V1.1-AR.txt) authorises isolated engineering. The [source](https://github.com/borvat/borvat-global-marketplace/tree/5d02d53fd4a9e08912921f2433ec04f8db7ba73a) extends the existing TanStack Start shop. The initial clean branch was `6b4c56979b5c703bf1748e89e03d4c7b926b6c9d`. The [reviewed choices](../../../apps/marketplace/docs/BORVAT_DECISION_LOG_V1.md) are BOR-DEC-165 through 167. The [innovation register](../../engineering/INNOVATION.md) records the public comparisons, baseline, acceptance criteria, measurements and proposed human trials. The Netherlands and Belgium open in Dutch, Germany in German and France in French. Belgium also supports French. English and Arabic are optional review languages.

## First five minutes

The private handout starts at `START.html` or `START-AR.html` after full extraction. It contains four standalone exercises, 13 two-page print files and a separate team archive. Keep names and relative paths intact. All participants, goods, amounts and exchanges are fictional.

| Task | What to check | Example |
| --- | --- | --- |
| Open **Bekijk de 20 facturen** | The first ten originals cost zero. With the charged-only filter the first visible original has position 11. Opening a line identifies its order. Clear both filters for a complete weekly CSV. | [Week](evidence/screens/invoice-week.jpg) · [Lines](evidence/screens/invoice-lines.jpg) |
| Try a different volume or unit cost | Simulating 1,001 originals gives €33.57. The last tier earns only two cents per extra original. Include credit processing in costs even though credits add no fee. | [Calculator](evidence/screens/pricing.jpg) · [Method](INVOICES.md) |
| Ask before buying | A French-speaking buyer in Belgium selects one offer. BORVAT may answer directly or compose a separate request to the selected shop. That shop replies to BORVAT. The competing shop sees no thread. | [Buyer](evidence/screens/question-buyer.jpg) · [Operator](evidence/screens/question-operator.jpg) · [Shop](evidence/screens/question-shop.jpg) |
| Ask after buying, or ask as a merchant | The buyer can find the pending platform reply. Merchant support has its own inbox for the shop and legal company. A catalogue or stock question can include a verified-format GTIN. | [Waiting answers](evidence/screens/order-answer.jpg) · [Visibility rules](SUPPORT.md) |
| Open **Waarom deze woensdag?** | Inspect the actual handover, notification and payment Wednesday without typing a reference. A hypothetical change shows both dates without moving funds. | [Earlier screen](evidence/screens/before.jpg) · [Desktop](evidence/screens/desktop.jpg) · [Phone](evidence/screens/phone.jpg) · [Arabic](evidence/screens/arabic.jpg) |
| Review a disputed handover | In the separate team lab an independent operator chooses between signed observations. The seller's forecast pauses until a decision. A stale page cannot change it. | [Choice](evidence/screens/review.jpg) · [Paused](evidence/screens/held.jpg) · [Decision](evidence/screens/decision.jpg) |

[Menu](evidence/screens/menu.jpg) · [Inventory and digests](evidence/kit-v2.json) · [Rebuild the menu](guide) · [Rebuild the worksheet](invoice-study)

**Separate planning workbook.** [The 13-week comparison](invoice-study/portfolio) is a private companion for the owner and accountant. The [worked example](INVOICES.md#compare-a-warehouses-six-outlets) shows how the legal seller and the cost of processing credits affect the estimate. The workbook has no service connection. Its [independent recalculation](evidence/portfolio.json) includes a two-cent warning even when the example still has a positive total. The [planning inventory](evidence/planner-kit.json) identifies five editable spreadsheets and five six-page PDF examples in the separate private archive.

## Three clocks

| Event | Authority and effect | What stays separate |
| --- | --- | --- |
| Verified original issuance | Group successful delegated originals once by Monday–Sunday in Europe/Amsterdam. Keep the historical issuer. If evidence conflicts, withhold the figure. | The seller's own ERP, a credit, download, copy, failed attempt, re-send or replay adds nothing. No entry is posted to seller balances. |
| Customer takes possession | Each parcel enters its own receipt week. Second Wednesday after the end of that week. Actual handover on Sunday 6 December 2026 gives 16 December, collection on Monday 7 gives 23 December. | Sale, payment, packing, point arrival, later notification and invoice time cannot establish possession. |
| Return ticket opens | Immediately reserve the affected seller's funds, including for a previously paid order. After 20 calendar days without return evidence or protected review, release the hold. A confirmed credit replaces the hold once. | Buyer withdrawal evidence survives the release. Separate companies using one warehouse cannot cover one another. A support inquiry alone is not a return. |

**Owner example.** Twenty orders at €5 give €100. A €50 ticket from an older paid order leaves €50 on Wednesday 16 December. A further €10 without handover stays outside that amount. Moving one €5 handover across midnight changes the forecast to €45 on the 16th and €5 on the 23rd. Moving only the time of the report leaves €50 on the 16th. A hold or estimate in this exercise moves no money. [Both outcomes](evidence/settlement.json).

The service also keeps the buyer's saved review on the effective receipt date. The [split-parcel example](BUYER.md) tests the instant before and at the hold deadline, a later collection, uneven cents and a late credit. No consumer deadline is inferred from this merchant accounting rule.

## Who can see a contact

The service constructs different responses before returning them. Seller views omit the checkout email, phone, encrypted contact fields and session material. Only a separate BORVAT consultation can reach a shop. A seller can still see the shipping information needed for that seller's order. Delivery and free-text content need continuing privacy review.

- New connected test orders seal email and phone with AES-256-GCM and a key derived from the guest session. The original guest can reopen the order. The server sees plaintext when processing it. Disposable keying depends on the original session. There is no live mail service or managed key recovery.
- The [legacy order paths](SUPPORT.md#contact-data-and-its-limits) received narrower queries, updates and fixed carrier destinations. Tests use a local fake transport. They do not prove deployed database policies, historical erasure or authority over carrier accounts.
- The offline conversation file is a replay of 11 steps across five languages and four viewers. Anyone with the file can inspect all scenarios. The connected team lab uses separate server-side sessions. Text checks reduce common disclosure routes but cannot guarantee that no person can share contact information.

## Boundaries of the evidence

| Layer | Reproduction and observation | Limits |
| --- | --- | --- |
| Standalone pages | On Chromium 156.0.8078.79, Firefox 142.0.1 and WebKit 27.2, exercise the invoice estimate, the buyer and merchant examples, both menu entries and the direct path from payout to parcel. [Browser record](evidence/browser.json). | Managed Chromium used exact local bytes through an intercepted document. Firefox and WebKit opened the actual files. Automated axe 4.10.3 scans cover only the recorded states. |
| Isolated marketplace | At the [tested source](evidence/package-v5.json) 305 commerce service tests, 156 frontend tests and 39 delivery tests passed. Type checks, lint with zero warnings and the 8 separate worksheet tests have individual receipts. | No third-party logins, existing cloud databases, historical migration replay or paid providers. The app builds and the companion worksheet have separate identities. |
| Calendar and recovery | [Calendar replay](evidence/settlement.json) covered 36,525 days and 5,000 synthetic statements. A [three-file restore](evidence/isolated.json) recovered pending work after interruption and rejected a wrong-company substitution with equal totals. | Single-host exercise. No operational backup time or production recovery objective is established. |
| Basket and availability | [Synthetic exercises](evidence/isolated.json) covered 20,000 baskets in four countries. A separate 100-seller, 10,000-offer run retained 50 orders after replay by 50 buyers. | In-process fixtures use artificial inventory delays. No promise about throughput or live demand. |
| Invoice register | [Volume observations](evidence/volume.json) include 12 checkpoints up to 1,001 originals, a credit, five further reads, weekly reset and the other company's empty register. | In-memory assumptions, local SQLite and one synthetic legal seller. The connected profile caps its register at 2,000 order portions. A company with several outlets is exercised separately in the model. |
| Local native software | [Warehouse and two accounting sites](NATIVE.md) retain the original failed controls, an opt-in temporary index and separate transaction checks. [Case list](evidence/native-cases.json). | The marketplace service and compiled browser exercise are distinct. Carrier, external payment and transfer events are simulated. No live fiscal or physical event is certified. |

**Register measurements.** A first pass reconstructed complete receipts, histories and service views to show a document line. The scoped read now selects the shop's references and original evidence directly. In the 1,001-original fixture the median of five reads was 915.35 ms before the change and 91.02 ms in the first narrowed run. After adding reconciliation and export checks, the final sample was 139.87 ms. These are separate runs with different concurrent workloads. They establish no production throughput guarantee. On the final run the CSV contained 1,001 unique references totalling 3,357 cents. It was identical after one credit. Five reads added no audit entries, a retry created no extra original and another company received zero rows.

**Browser results.** The seven storefront configurations passed 245 automated scans in the isolated build. The separate team archive had 33 scripted checks on its standard route and 17 on the six-shop exercise. The new questions route exercised a lost opening response and one competing seller on the same item. The second seller had zero rows. The connected profile's 22 checks included restart and the buyer's pending replies. No automated scan establishes full accessibility. There has been no user study or live identity integration.

**Reading the numbers.** The [historical command record](evidence/commands.json) identifies the source before each command, the command, output digest, elapsed interval, counters when available and failed attempts with follow-up IDs or open holds. The first targeted buyer regression has just the source and retained summary. Never add duplicate runs. Private raw logs, local test credentials, temporary sites, browser traces and third-party page contents stay outside the repository. The [source index](evidence/sources.json) dates public responses used in the review. Facts about ports, roles and providers still require independent confirmation before external use.

## Failures and remaining decisions

| Status | Observation | Next evidence needed |
| --- | --- | --- |
| **PASS in the scoped profiles** | The direct receipt link removes ten reference characters and one interaction in the scripted comparison. The week keeps its total during filtering. A duplicate request cannot add an invoice fee. | Observe task time, mistakes, comprehension, work for BORVAT and support requests with authorised traders. No human usability study was performed. |
| **PARTIAL** | Isolated merchant and buyer workflows use synthetic identities, local review states, a disposable contact key, simulated payments and signed carrier fixtures. The connected profile admits one shop per company. | Obtain merchant and provider acceptance, operational role and key controls, identity and recovery tests, an independently verified carrier sandbox and tax review for NL, BE, DE and FR. Validate several stores per legal company before consolidating real usage. |
| **FAILED in both unindexed warehouse controls** | A ten-second wait for the remaining order to appear closed after reload failed. With a temporary index, the original B01 assertions can complete on fresh sites. | Keep the default failure visible. Review repeated order reads, lock guarantees, write cost, rollback and performance at realistic scale with the database owner. |
| **BLOCKED on trial 10, PASS for the diagnostic run on trial 11** | The first run with the distributed V2 server saved 56 passing cases but the installer timed out. With the same server and limits, after the other browser suites finished, the process exited 0 in 729.60 seconds with 56 upstream passes. | Track both the wrapper outcome and individual case files. Avoid treating this as a latency objective or extending it to the unindexed profile. |
| **BLOCKED** | The native bootstrap records OS identity isolation as blocked even after all case assertions succeed. The formal C1 gate remains closed. | Provide independent operating-system identities in the approved native environment and the missing financial foundation decision and stage evidence. |
| **FAILED against original parity** | The bounded source review accounts for 499 paths, 334 unchanged and 165 reviewed changes including one move. The byte-for-byte reference comparison fails and 69 original binary assets remain unresolved. | Obtain authorised originals and check their individual hashes. Preserve the immutable recovery manifest. |
| **NOT TESTED** | A01–A35 retain their original formal `NOT_RUN` state. No live credentials, bank, legal invoice, external message, merchant invitation, customer data or deployment was used. | Execute formal acceptance only with its prerequisites. Production and any binding tariff, policy, processor cost or use of real data need separate decisions under §13. |

### What changed after a failed check

- A saved buyer review used the notification time. The targeted regression failed, then passed with the effective handover. The second reviewer and lost-response checks retain both observations and reject a stale choice.
- Early support and guest-switch exercises exposed missing routing and a new guest's first response omitted the session binding. Checks now cover the first successful creation, changes across tabs, hidden drafts, alternate offers, retry and expiry. Earlier UI failures also included a test profile with the wrong invitation state and a read before the list had loaded.
- Earlier fee tests covered a provisional tariff. The current model uses the owner's weekly thresholds. A changed timestamp field broke an exact private-register comparison. The updated assertion verifies the narrowly scoped issue time. A localized direct entry initially opened the wrong page. The current route checks the locale and requested pane and keeps the direction of numbers stable on narrow screens.
- Local browsers blocked some direct Chromium file loads. The review keeps the limitation explicit, exercises exact bytes there and uses two independent file readers for local links. No remote site or externally hosted resource is required.

### Check the record

Run `python3 -B docs/commerce-integration/2026-12-15-receipts/verify.py` from the repository root. Supply the private review ZIP or the exact extracted directory to compare its files too. The optional argument `--planner /path/to/BORVAT-13W.zip` checks the planning archive independently. [Reproduction and rollback](RUNBOOK.md#rollback-and-integrity) use a separate checkout with fresh synthetic data. Preserve historical records and the disabled default.

The private ZIP has SHA-256 `2ce958cd3edda6b5661382ec8163e7d16531cdb87eeb5f208c57a4bea3283a96`. Its team laboratory has SHA-256 `2db5aa566739f0bd1894d75af036f4286c86f70c7db9a05aeab250cd82282944`. These values identify the distributed review files only.
