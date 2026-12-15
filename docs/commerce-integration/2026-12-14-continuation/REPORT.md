# BORVAT four-market engineering review

14 December 2026 · [Source identity](evidence/source.json) · [Walkthrough](RUNBOOK.md) · [Native stock and accounting](NATIVE.md) · [All 35 acceptance cases](ACCEPTANCE.md) · [Receipts](evidence/commands.json)

**Recommend an internal product review. Keep real checkout closed.** A customer can compare delivered prices, choose a seller, reserve the goods, follow separate parcels and request a partial return in the test shop. A separate exercise used actual local ERPNext postings. Money movement, external delivery, official seller checks and tax filing remain unproven.

The executable snapshot is [`f6655c2`](https://github.com/borvat/borvat-global-marketplace/commit/f6655c2ba1a562e123725fe989a6098dc2b84d9d). This continues the [previous review](https://github.com/borvat/borvat-global-marketplace/blob/f6655c2ba1a562e123725fe989a6098dc2b84d9d/docs/commerce-integration/2026-12-14/REPORT.md) on `feature/borvat-signature` with 47 additional commits since `9b45477`. The evidence and continuity updates that follow the snapshot are documentation. Build and run the recorded source to compare results. The target is `fix/bol-parity-20261103` at `ed2c31f`. The draft remains separate from production.

## What a shopper can tell us

Open the [Dutch home page](evidence/screens/shop-nl.jpg). The destination determines the delivery calendar and the set of eligible offers. A language choice alone leaves that destination intact. Dutch starts in the Netherlands and Belgium, German in Germany and French in France. Belgium also offers French explicitly. English and Arabic are optional. The shop uses EUR.

| Decision | Visible evidence | What to observe in a moderated test |
| --- | --- | --- |
| Can I recognize and buy a specific item? | BORVAT Studio in [Delft](evidence/screens/studio-nl.jpg), [Berlin](evidence/screens/studio-de.jpg), [Brussels](evidence/screens/studio-be.jpg) and [Paris](evidence/screens/studio-fr.jpg) | Tap a numbered item in the illustration. Check the exact variant, pack, shop, availability and current total before adding. The image alone carries no price or stock authority. |
| Can I stay below a budget? | [Price with delivery](evidence/screens/delivered.jpg), [maximum](evidence/screens/maximum.jpg), [gifts](evidence/screens/gifts.jpg) | Ask why a €29.95 pot falls outside a €30 delivered budget. The €4.95 test delivery takes one pack to €34.90. Remove only the maximum. Change the seller and verify the date. |
| Can I choose among similar offers? | [Two on a phone](evidence/screens/compare.jpg), [differences](evidence/screens/difference.jpg), [third seller](evidence/screens/third.jpg) | Up to three products can be selected. Switch pairs on a narrow screen. Change the size and follow the exact offer without a silent cart edit. |
| Can I come back to a decision? | [List budget](evidence/screens/budget.jpg), [transfer preview](evidence/screens/list-file.jpg), [price change](evidence/screens/reprice.jpg) | Save privately. Export a selection intentionally. In another profile, review current prices, unavailable lines and delivery before choosing a name and budget. File transfer is independent of account sync. |
| Can I trust the next action? | [Requote](evidence/screens/delivery.jpg), [delayed parcel](evidence/screens/parcels.jpg), [recall notice](evidence/screens/inbox.jpg), [stale cart](evidence/screens/unavailable.jpg) | Require a new decision on changed terms. Identify the affected parcel. Check an unread notice after a recall, revisit the old order and reopen the basket. Ineligible items must stop checkout and repurchase. |

### An item that costs more can make a basket cheaper

In the team lab the buyer picks a €29.95 pot from B and a €19.95 bottle from A. A and B charge €4.95 each. The same bottle costs €20.95 from B. B waives standard shipping from €50.00. The order changes only after the buyer compares and confirms.

| Test checkout | Original goods | Original delivery | Initial total | Total at B | Saving |
| --- | ---: | ---: | ---: | ---: | ---: |
| By shop in the team lab | €49.90 | €9.90 | €59.80 | €50.90 | €8.90 |
| Combined in the portable demo | €49.90 | €4.95 | €54.85 | €50.90 | €3.95 |

The [comparison](https://github.com/borvat/borvat-global-marketplace/blob/f6655c2ba1a562e123725fe989a6098dc2b84d9d/apps/marketplace/src/lib/commercial/basket-plan.ts) considers whole lines, equivalent SKUs, pack counts, available units and destination-specific rates. It checks the combined quantity if lines merge and rechecks the choice at confirmation. Above 8,192 combinations it retains a bounded single change if one is available. A globally lowest cost is not guaranteed. The [independent replay](evidence/combinations.json) examined 916,352 assignments over 20,000 synthetic baskets using both checkout policies. It recorded 3,186 unchanged baskets, 6,503 single changes and 10,311 multiple changes. They do not predict conversion rates.

## Architecture and failure boundaries

The existing application serves the shop and the staff workspace. The buyer can use a portable build or a local server build with distinct persistence and test boundaries. Only the server profile exercises independent buyer and employee sessions. The default build retains the checkout hold. An operator can reproduce an isolated failure without a hosted database.

```mermaid
flowchart LR
  UI["BORVAT buyer, seller and staff views"] --> Mode{"Build profile"}
  Mode -->|single file or local| A["Browser test state"]
  Mode -->|connected test| B["Commerce service"]
  A --> R["Shared market rules"]
  B --> R
  B --> C["Orders, quotes, command journal"]
  C --> W["Warehouse adapter"]
  C --> F["Accounting adapter"]
  C --> P["Payment and carrier simulations"]
  W --> L["Test doubles or separate local ERPNext exercise"]
  F --> L
  C --> X["Review queue and independent confirmation"]
```

| Source of a decision | Responsibility | What happens on failure |
| --- | --- | --- |
| [Market rules](https://github.com/borvat/borvat-global-marketplace/tree/f6655c2ba1a562e123725fe989a6098dc2b84d9d/packages/markets), [catalogue](https://github.com/borvat/borvat-global-marketplace/blob/f6655c2ba1a562e123725fe989a6098dc2b84d9d/packages/commerce-server/catalog-match.mjs) | Identify the exact product, SKU, GTIN and pack. Keep shop availability, terms and prices separate. | A valid digit check cannot approve the wrong product. Matching and publication require separate actions. [Receipt](evidence/matching.json) |
| [Shop navigation](https://github.com/borvat/borvat-global-marketplace/blob/f6655c2ba1a562e123725fe989a6098dc2b84d9d/apps/marketplace/src/lib/commercial/buyer-discovery.ts), [buyer UI](https://github.com/borvat/borvat-global-marketplace/tree/f6655c2ba1a562e123725fe989a6098dc2b84d9d/apps/marketplace/src/components/commercial/shop) | Keep destination, language and filters on the route. Distinguish one-pack totals from a multi-line basket. | Navigation can outlive a price, stock status or safety action. Recompute and show changed terms before purchase. [Receipt](evidence/connected.json) |
| [Service](https://github.com/borvat/borvat-global-marketplace/blob/f6655c2ba1a562e123725fe989a6098dc2b84d9d/packages/commerce-server/runtime.mjs), [storage](https://github.com/borvat/borvat-global-marketplace/blob/f6655c2ba1a562e123725fe989a6098dc2b84d9d/packages/commerce-server/store.mjs) | Reprice, validate the selected shop and store the order and outstanding effects. | An interrupted operation may already have committed. Look up the original result. Let a reviewer handle missing or mismatched evidence. [Receipt](evidence/recovery.json) |
| [Stock and invoices](https://github.com/borvat/borvat-global-marketplace/blob/f6655c2ba1a562e123725fe989a6098dc2b84d9d/packages/commerce-server/native-receiver.mjs), [returns](https://github.com/borvat/borvat-global-marketplace/blob/f6655c2ba1a562e123725fe989a6098dc2b84d9d/packages/commerce-server/return-series.mjs) | Keep reservation, parcel, delivery line, invoice, inspection and credit connected for the same company. | A repeated product in two deliveries needs two distinct physical line references. Avoid duplicate credits and hold inspected inventory apart. [Ledger evidence](NATIVE.md) |
| [Funds](https://github.com/borvat/borvat-global-marketplace/blob/f6655c2ba1a562e123725fe989a6098dc2b84d9d/packages/commerce-server/reconciliation.mjs), [late events](https://github.com/borvat/borvat-global-marketplace/blob/f6655c2ba1a562e123725fe989a6098dc2b84d9d/packages/commerce-server/expired-payment.mjs) | Retain per-payment differences, seller liability, bank evidence and prior decisions. | A late simulated capture cannot reclaim released units. A previous payout can leave a seller short. Separate investigation and approval, then require the corresponding shop receipt. [Late payment](evidence/late.json) · [Shortfall](evidence/shortfall.json) |
| [Seller workflow](https://github.com/borvat/borvat-global-marketplace/tree/f6655c2ba1a562e123725fe989a6098dc2b84d9d/apps/marketplace/src/components/commercial/operations), [support](https://github.com/borvat/borvat-global-marketplace/blob/f6655c2ba1a562e123725fe989a6098dc2b84d9d/packages/commerce-server/support.mjs) | Queue price sheets and delivery terms for review. Prioritize buyer replies and keep appeals separate. | Published terms stay in place while a change is pending. A delivery-linked review must reflect a delivered item. [Prices](evidence/prices.json) · [Replies](evidence/screens/reply.jpg) · [Ratings](evidence/screens/ratings.jpg) |

A buyer can record a withdrawal separately from physical shipment and inspection. The lab generates [a local receipt](evidence/screens/notice.jpg). There is no external mail delivery. The [annual goods exercise](evidence/annual.json) uses invented totals, exclusions and corrections. Applicability, retention, tax treatment and filings still need a qualified review.

## Evidence from the clean snapshot

The [verification script](verify.py) checks the archived file inventory and independent invariants without installing packages. Run `python3 verify.py` in this directory. For the actual applications and separate accounting runs use the [runbook](RUNBOOK.md). The rows below exercise overlapping paths. Adding their counts together would be misleading.

| Area | What completed | Limit |
| --- | --- | --- |
| [Commands and logs](evidence/commands.json) | 51 commands in six groups. 48 exited successfully. Three deliberately evaluated holds exited nonzero and remain open. | The native exercise and hosted workflow have separate evidence below. |
| [Application](evidence/logs/types-unit.txt) and [services](evidence/logs/service.txt) | Type checking completed. 136 app tests and 224 service tests passed. The held default, connected and isolated builds and HTTP checks completed. | Scoped, allowlisted suites using fictional records. No original data-dependent fixture purges. |
| [Full lint](evidence/lint.json), [preserved output](evidence/emission.json) | No warnings or errors on 387 files, including a separate 151-file target. For the initial mechanical changes, two commit pairs emitted identical JavaScript for 135 and 13 files respectively. | The emission comparison covers the named maintenance commits only. Functional changes later in the branch need their own tests. |
| [Portable package](evidence/packages.json) | One HTML digest across [Chromium](evidence/portable-chromium.json), [Firefox](evidence/portable-firefox.json) and [WebKit](evidence/portable-webkit.json). Four routes and 108 screen captures per engine. The [local ZIP](evidence/local.json) was separately unpacked and run. | The browser harness served the document in memory at a loopback URL. Direct file navigation depends on local policy. Include real devices, assistive technology, file viewers and keyboard users in the next review. |
| [Rendered checks](evidence/coverage.json) | Seven locale and viewport journeys with 245 accessibility scans. Ten connected and lab exercises with 82 checkpoints and 180 additional scans. No violations reported by these automated scans. | Screens may overlap. A clean automated scan cannot establish accessibility conformance. |
| [Lab](evidence/lab.json) and [file transfer](evidence/transfer.json) | Fresh extraction with separate local buyer, seller and staff profiles. Reviewed applications, competing edits, parcels, withdrawal, support, file transfer and order history. | In-memory or temporary local identities and test providers. No verified seller integration. |
| [Native exercise](NATIVE.md) | Clean source, two fresh ERPNext test sites, 56 upstream cases, 12 marketplace service cases, 13 compiled cases and a seven-check mobile journey. Actual local stock, quarantine, credit and voucher checks. | The operation used controlled payment and carrier messages. OS identity isolation is blocked. [Timing evidence](evidence/warehouse-timing.json) records residual diagnostics. |
| [Hosted workflow](evidence/hosted.json) | All four jobs for the executable snapshot were stopped by an account-level hold before starting any steps. | A local run cannot make the hosted result green. Re-run it after the account issue is resolved. |

### Three operational decisions

**Keep catalogue requests bounded.** The [capacity exercise](evidence/capacity.json) seeded 100 shops, 1,000 products and 10,000 offers on one host. Grouping reduced raw catalogue bytes from 11,989,592 to 2,261,868, and gzip bytes from 264,626 to 76,179. The grouped burst performed 100 simulated inventory reads, with up to eight concurrently. Across 50 calls, grouped catalogue p95 was 307.89 ms and quote p95 was 53.56 ms. The flat exercise used three catalogue calls, so it does not support a latency comparison. The 50 buyers and their replays ended with 50 orders, 50 reservations and 50 simulated payment intents. Rehearse over a representative network with paged data, separate hosts and a sustained workload before setting targets.

**Reconcile the individual entry.** During a [25-hour local day](evidence/day.json), two 02:30 entries had different time offsets. Opposing one-cent errors still blocked closure despite a zero net difference. A corrected extract, separate bank evidence and another administrator were required to close €128.80. Keep traceable corrections and a reviewer separate from the operator.

**Restore the related state together.** The [three-file rehearsal](evidence/restore.json) restored a synthetic snapshot of 32 orders including eight cancellations. Twenty-four provider refund acknowledgements were missing locally. After two forced stops, seven and then seventeen were recovered. No refund was dispatched again. A copy carrying the same total under the wrong company was rejected. This measures local recovery only. Define acceptable data loss and recovery time, then repeat on the intended infrastructure.

### Findings that changed the implementation

- A native test found an ambiguous physical delivery reference when the same SKU crossed parcels. [Pinning each invoice line and return to its own delivery](https://github.com/borvat/borvat-global-marketplace/commit/fe118fb) preserved quantities and attribution in later fresh runs. Earlier failures and timeouts remain in the [attempt history](evidence/native.json).
- Repeated updates could duplicate an annual review panel. Distinct view keys and a repeated refresh check now cover the [quarterly view](evidence/annual.json).
- A redundant navigation could abort a resource during a French journey. The final review rebuilt and reran that path with resource-failure assertions enabled. No browser served a build being overwritten during the recorded runs.
- A buyer could return through a stale order link after a recall. The [updated journey](evidence/connected.json) checks both shops, affected repurchase actions, the notice and the reloaded basket. Unaffected offers remain accessible.

## Build identity

The [build comparison](evidence/build-comparison.json) distinguishes two fresh builds of the same commit from an exact copy of the primary output. A different worktree, build time and generated identifiers changed five of 339 output entries. The copied output matched all 339. Both follow-ups completed the native checks on fresh sites. The [timing note](NATIVE.md#observed-diagnostic-windows) preserves the limits of attribution.

## Open decisions before a pilot

1. **Entity and funds.** Establish who contracts with the buyer, who receives funds and who owns each accounting entry. Obtain the foundation and stage decisions. The [C1 gate](evidence/logs/release-hold.txt) continues to report missing release authorization, foundation approval and evidence. All 35 formal acceptance cases retain their original status.
2. **Products and legal review.** Review seller identification, consumer rights, privacy, tax, product evidence and claims by jurisdiction. The [bounded source register](evidence/logs/evolution.txt) accounts for 334 unchanged and 165 reviewed files, including one move, among 499 historical text files at the executable snapshot. [Original text parity](evidence/logs/historic.txt) and [completeness](evidence/logs/completeness.txt) remain open. The 69 missing original binaries cannot be counted as recovered from new artwork.
3. **Integration and operation.** Bind actual test tenants and verify payment, seller settlement, carrier, catalogue, invoice and tax identities together. Prove database and process isolation. Reconcile a failed delivery, a return after payout and an interrupted posting. Restore a backup in an independent environment.
4. **Pilot decision.** Finish [case-by-case review](ACCEPTANCE.md), restore hosted checks and record a witnessed end-to-end release candidate. Keep the current checkout hold until the responsible reviewers agree on the remaining exposure.

No action in this checkpoint merged a branch, deployed the shop, collected a payment, sent a customer message or opened a seller payout.
