# BORVAT · Receipts, returns and a working day for six shops

**14 December 2026** · [Executable source](https://github.com/borvat/borvat-global-marketplace/commit/2c70e6186761d7ae4394c29da5dd2372685c5152) · [Walkthrough](RUNBOOK.md) · [Six participant sessions](PILOT.md) · [Settlement rules](SETTLEMENT.md) · [Two ERPNext sites](NATIVE.md) · [Draft review](https://github.com/borvat/borvat-global-marketplace/pull/39)

**The customer’s receipt of each parcel sets the week.** An order, a payment, an invoice, a warehouse dispatch and an arrival at a pickup point can all exist without starting the clock. Sunday 6 December 2026 closes a week due Wednesday 16 December. A Monday 7 December collection belongs to Wednesday 23 December. A carrier report arriving on Monday can still prove a Sunday handover.

![BORVAT Direct showing a €50 forecast, a return and a preparation task](evidence/screens/nl-NL-desk.jpg)

The pilot is a private review of the existing marketplace. It covers the Netherlands, Belgium, Germany and France, with Dutch as the default. Belgium supports Dutch and French. The additional English and Arabic views are optional. All payment and carrier facts are fictional. There is no live checkout or actual disbursement.

The [private review kit](evidence/review-kit.json) opens with a Dutch index. It links the six builds, five language guides, five short captioned walkthroughs and a four-sheet workbook. The same seller export supplies seven example statements. The [four tasks](PILOT.md) are ready for six participants. After extracting all 27 files the [index check](check-index.mjs) verified them again. It followed the three HTML routes in seven regional and language settings, identified all 17 distinct linked files and checked four widths per setting. The 49 checks per browser produced identical result records before packing and after extraction on each of Chromium, Firefox and WebKit. The exercise sheet is blank. No completion time or real seller feedback is inferred from browser tests.

## Follow the money

The [four-Wednesday exercise](CASHFLOW.md) follows an older return through the next four payment periods. If the entire €100 has already been paid before a €50 ticket opens, the shop shows a temporary €50 shortfall. A release can clear the shortfall without another payment. The other company keeps its €80. This separate worksheet assumes the full amount shown at 13:00 is paid at 14:00 on each Wednesday. No bank cutoff has been agreed.

The merchant profile creates twenty €5 orders in a prior week and delivers them between 30 November and 6 December. They contribute €100 to 16 December. An older sale, already paid out on 2 December, gets a €50 return request on 10 December. The request reserves €50 from the same shop immediately. Another paid €10 order still awaiting handover contributes nothing.

| Change only this fact | Expected effect |
| --- | --- |
| [Customer receives on Sunday, reported on Monday](evidence/screens/nl-NL-late-proof.jpg) | The parcel keeps its 16 December maturity. |
| [Move five receipts to the following Monday](evidence/screens/nl-NL-split.jpg) | €25 due on 16 December and €25 on 23 December after the €50 hold. |
| [Place the €10 order at the pickup point](evidence/screens/nl-NL-awaiting-collection.jpg) | No scheduled date for that order. |
| [Customer collects the €10 parcel on 14 December](evidence/screens/nl-NL-after-collection.jpg) | Newly eligible on 30 December. The existing €50 for 16 December stays unchanged. |
| [No return, transport, dispute or review after 20 days](evidence/screens/nl-NL-release.jpg) | The €50 hold expires. Earlier observed payments remain paid. |
| [Hand the return to a carrier](evidence/screens/nl-NL-claim-proof.jpg) | The amount stays protected. A final matched refund replaces its hold once. |

The [service](../../../packages/commerce-server/seller-settlement.mjs) verifies each company, order, invoice, payment and physical event before building the [shared projection](../../../packages/markets/settlement.mjs). Both the connected shop and the offline calculator read that projection through the [typed view contract](../../../apps/marketplace/src/lib/commercial/merchant-desk.ts). The calculator has separate state. Trying a different date cannot modify a real or lab order.

The 20-day clock is a merchant reserve assumption for the exercise. It does not settle the buyer’s statutory rights. The [full contract](SETTLEMENT.md) covers local time, split shipments, partial refunds, fee rounding, old claims, payment observations, holds larger than proceeds, controls and unresolved cases.

## Work the merchant can finish

- **Start with the next action.** The daily view links a task directly to its order. It distinguishes a reply, preparation, a returned item, an accounting document, a delayed shipment and an unresolved issue. An active withdrawal pauses dispatch prompts. The payout view can find the order, parcel or ticket and export an itemised CSV.
- **Count the right pack.** [The pick list](evidence/screens/nl-NL-picking.jpg) groups paid open units by product. The example accepts EAN `2098406000050`, its normalized GTIN `02098406000050` and the matching SKU. A worker can check two packs, then open the order to confirm an action. A concurrent pick invalidates the first worker’s count. Scanning alone creates no stock movement.
- **Change several prices together.** [The preview](evidence/screens/nl-NL-price-paste.jpg) compares €5.00 with €5.35 and €69.95 with €71.99. Paste up to 50 identifier and price pairs from a spreadsheet. Ambiguous matches, duplicated representations of one offer and malformed rows stop submission. A separate approval publishes the proposal. Existing orders retain their earlier prices.
- **Share a warehouse while keeping ownership separate.** [Six test shops](evidence/screens/nl-NL-merchant-review.jpg) use one simulated stock service. The same bottle starts with 28, 12, 6, 7, 8 and 9 available units respectively after reservations. Each seller sees its own records. A seventh invitation has no approval. The setup does not infer a merchant’s legal identity from a barcode or a shared location.
- **Decide who issues the document.** [The issuer choice](evidence/screens/nl-NL-invoice-choice.jpg) is versioned per approved shop and legal company. The seller can keep its own system or explicitly acknowledge delegation. New orders retain their accepted source. A later credit follows the original invoice even after a switch. The marketplace stores route and reference evidence. The accounting receiver retains responsibility for the document. The lab exposes a clearly labelled TEST record.
- **See exactly when a payment becomes eligible.** Compare [the Dutch forecast](evidence/screens/nl-NL-payout.jpg), [Belgian French daily view](evidence/screens/fr-BE-desk.jpg), [German picking screen](evidence/screens/de-DE-pick.jpg) and [optional Arabic calculator](evidence/screens/ar-calculator.jpg). Only the operator can review the six rows together.

The connected rehearsal checks these paths in [14 seller and buyer scenarios](evidence/merchants.json). It uses the same server application as the other lab profiles. The new rehearsal is enabled by an explicit startup option. It does not grant access through an anonymous seller selector.

In a separate [six-shop pricing exercise](RUNBOOK.md#verify-six-prices-for-the-same-barcode), all sellers submitted proposals for the same GTIN. Four were approved, one was declined and the sixth was withdrawn. The first shop's proposal came from two workbook rows. Each browser selected the six offers before review and under five market and language settings afterwards. All item prices matched the decisions. The six stock counts, pick lists, receipt dates, transfers, holds and prior proceeds stayed unchanged. See [Chromium](evidence/six-chromium.json), [Firefox](evidence/six-firefox.json) and [WebKit](evidence/six-webkit.json). These are automated browser profiles with simulated backends.

The first Chromium trial had a faulty check in the separate workbook replay. It replaced the first comma in the full product row, including the comma in “Thermosfles 500 ml, lila”. The corrected [check](six-shops.mjs) reads the single visible price field, checks the EUR symbol, and compares the complete amount at two decimal places. The seller package and the workbook stayed unchanged. The three runs have identical price and stock results.

## Buyer choices

![A basket with an optional price saving and a different earlier window](evidence/screens/nl-NL-basket.jpg)

The [basket planner](../../../apps/marketplace/src/lib/commercial/basket-plan.ts) compares the whole shipped price, the latest estimated arrival and the number of sellers. A switch keeps the variant, pack and quantity, includes standard freight, and requires review. It can cost more to arrive earlier. A single seller may still use several parcels. The buyer can cancel or undo the change.

| Offline exercise | Gross total including standard delivery | What a customer can decide |
| --- | ---: | --- |
| Existing three items across two shops | €120.85 | Keep the current selection |
| [Lower total](evidence/screens/nl-NL-price.jpg) | €116.35 | Save €4.50 after shipping |
| [Earlier arrival with one seller](evidence/screens/nl-NL-faster.jpg) | €123.85 | Decide whether the earlier window is worth €3 |

The Belgian lab also exercises an offer costing €2.05 more for an earlier window. A cutoff change during review invalidates stale consent. The Netherlands exercise compares a one-seller alternative that would cost €11 more. Dates, delivery promises and availability are illustrative.

The test compares up to 8,192 combinations before falling back to a bounded one-line search. Limited search does not promise a global optimum. Identical alternatives combine their advantages. A [separate replay](evidence/combinations.json) checked 20,000 small baskets and 916,352 assignments across the four markets and both checkout policies.

## What was measured

[Source](evidence/source.json) · [Before and after](evidence/snapshot-check.json) · [Commands and outputs](evidence/commands.json) · [Browser counts](evidence/coverage.json) · [Distribution hashes](evidence/packages.json) · [Earlier failures](evidence/attempts.json)

| Check | Result at the named source |
| --- | --- |
| Service and marketplace tests | 251 service cases and 144 app cases. Type checks include the main app and the standalone seller preview. |
| [ESLint](evidence/lint.json) | 409 app files and a 173-file subset. Both reports have zero warnings and errors. The subset overlaps the full run. |
| [Calendar and claims](evidence/settlement.json) | First and last instant on 36,525 days from 2000 through 2099. 73,050 date boundaries, 73,050 hold deadlines and 5,000 generated statements covering 65,248 parcels. |
| [Native adapter unit tests](evidence/logs/native-fee.txt) | 28 Python tests. The separate [native execution](NATIVE.md) checks the real local accounting documents. |
| [Service load exercise](evidence/capacity.json) | 100 fictional shops, 1,000 products, 10,000 offers and 50 concurrent simulated purchases. Grouped and flat adapters both keep 50 reservations through replay. This is a local service experiment. |
| [Interrupted command restore](evidence/restore.json) | The test recovers 24 interrupted commands, rejects a matching amount under the wrong company and avoids issuing duplicate instructions. |
| Browsers | Three engines open the merchant previews, basket exercise and full portable store. The four files produce 540 captured views. Firefox and WebKit load files directly. Managed Chromium receives the exact HTML bytes in memory with other requests blocked. |
| Connected and lab checks | 96 documented checkpoints including seller tasks and six-shop reconciliation. The local package and isolated browser suites each retain six additional checks. |
| [Word wrapping](evidence/layout.json) | Chromium measured 399 combinations of language, page and viewport in the Dutch-entry seller file. This catches a final letter wrapping onto a separate line even when the page itself fits. |
| [Device clock](evidence/device-clock.json) | [Chromium replay](device-clock.mjs) compares the seller file in Amsterdam, Honolulu and Kiritimati. Seven market and language choices on eight dates give 168 receipt views and 21 additional uncollected parcels. |
| Accessibility sampling | 550 automated checks across target markets, connected workflows and standalone seller and basket views. This is sampled technical evidence. A manual assistive-technology review remains necessary. |
| Hosted checks | [Four hosted jobs](evidence/hosted.json) reported failure before executing any steps. The private local runs supply the test observations above. |

The [browser replay history](evidence/browser-retries.json) retains 23 earlier attempts across 19 commands that timed out. The initial schedule used two workers. The replays ran one command at a time against the same clean source and built files. The action limits of 6.5, 7.5 and 30 seconds remained unchanged. Thirteen of the repeated commands used Playwright's Chromium headless shell 1194 for their successful run via the existing browser selection option. Firefox and WebKit kept their original binaries. This is functional evidence for the listed combinations. It does not certify timing under load or clear a timeout observed with another binary. See [versions and replay settings](RUNBOOK.md#browser-versions-and-timeouts).

After those replays, 58 of the 61 local commands returned a zero exit. [Release eligibility](evidence/logs/release-hold.txt), [historic source parity](evidence/logs/historic.txt) and [full asset recovery](evidence/logs/completeness.txt) returned the expected three nonzero exits. Each stays open. The [bounded change register](evidence/evolution.json) accounts for 334 unchanged paths, 165 reviewed changes and one move within the 499 imported text entries. The old byte comparison continues to differ. There are 69 outstanding original assets.

The command records distinguish the SHA-256 of raw output from that of the archived log. Archived text removes terminal controls, trailing spaces and surplus final line breaks. Local machine paths use placeholders. Larger files are compressed. Browser captures, test order references and traces contain fictional examples. Local sessions, raw database output and private runtime data are excluded. [Verification](verify.py) checks file hashes, totals, dates and cross-references offline. It cannot certify deployment.

## Findings and boundaries

1. A separate legacy financial view still showed a fixed example date. It now reuses the same receipt calculator and distinguishes historical document samples. Both seller views preserve the delivery rule.
2. The standard Belgian lab initially failed on the French delivered state. A visible current-status label now uses the same localised text as its tracking view. Regression checks retain the French assertion and exercise all five languages. The [earlier result](evidence/attempts.json) and [successful journey](evidence/lab.json) are separate.
3. In narrow layouts the last letter of the Dutch, German and English calculation label could wrap by itself. The button now allows space for complete words. The narrow stock view pairs each label with its value. The [layout replay](layout-replay.mjs) checks the rendered text and selected control sizes. Counts accept Arabic digits. Invalid precision stays visible for correction with the forecast removed.
4. Six runs hit a 10-second wait in the external warehouse browser after the BORVAT and ERPNext checks completed. A seventh reached the installer deadline. Two more ended at preflight or during a workspace interruption. Attempt 9 has 55 upstream passes and one failure. See [attempts](evidence/attempts.json) and [timing](evidence/timing.json). A [separate warehouse run without the marketplace](NATIVE.md#does-the-browser-also-stall-without-borvat-orders) also hit a 10-second limit after 11 browser scenarios. The original time limits and assertions remain in place. Resolve the refresh cost and concurrency questions before relying on warehouse latency.
5. A separate [tenth run with the packaged server](NATIVE.md#recheck-with-the-packaged-server) verified all 340 server and public files against the team archive. BORVAT and the two-company exercise completed successfully again. The installer reached its 900-second limit after 55 upstream passes, with the final warehouse browser result still outstanding. No combined trial passed.

The [earlier implementation](../2026-12-14-continuation/REPORT.md) and [A01–A35 acceptance map](../2026-12-14-continuation/ACCEPTANCE.md) retain their tested identities. The owner's strategic direction includes first-party retail, independent sellers, shared logistics, hybrid accounting and less repetitive work for merchants. The six-shop exercise tests the core flow first. Wholesale and returned-stock auctions remain separate later projects. No subscription terms, seller fee schedule, ranking policy, bank agreement or legal appointment can be inferred from fixture data.

Before live use, isolate the production identities, verify legal sellers and issuer mandates, qualify the warehouse and accounting interfaces with independent review, obtain customer handover and return evidence from a real carrier, integrate a licensed payment provider and reconcile actual statements, cutoffs and payout approvals. Review country-specific tax, privacy, withdrawal and accessibility requirements. Keep the existing default hold, 35 formal acceptance cases and source recovery work visible.

**Rollback.** Stop private lab processes, discard the fictional databases and remove the portable files. To remove an accepted change from the branch use a reviewed revert that preserves published history. No production migration or payment task was installed.
