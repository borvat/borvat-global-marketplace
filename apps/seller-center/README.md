# BORVAT Seller Center

This standalone rehearsal carries the approved 20 December design forward from `6689b69`. The entry view is Dutch for the Netherlands and Belgium. Sellers can also choose German, French, English or Arabic. A separate Arabic review file starts in RTL. The market on an order stays independent of interface language.

## Run locally

Use Node 24 and the marketplace's pinned install, including development packages. With `apps/marketplace/node_modules` present there is no separate install here. From this directory run `npm start` and open <http://127.0.0.1:4173/>. Only the built page, one stylesheet and one script are available. `npm run build` additionally writes these self-contained files for private review.

- `dist/BORVAT-Seller.html`
- `dist/BORVAT-Seller-AR.html`

Open a built file in a browser which permits local HTML. The source `index.html` is a build template. Both files include the same five interfaces, fonts, synthetic assortment and license notices. The policy blocks external requests. See the [walkthrough](THREE-JOURNEYS-GUIDE.md) for the merchant tasks.

## What persists

The exercise uses three fictional companies and four shops. Only sample actions belong in this exercise. Each action includes shop, company, previous revision and test clock. A tab can recover by replaying valid events in order. Unsupported storage falls back to memory. Invalid history is left untouched until the user resets the selected shop. The session ends on tab closure, subject to browser session restore. There is no account, server, encrypted vault or synchronization across devices. A copied tab can start with a copy of the old session.

The example owner can open all four shops. Noord & Co and Noord Atelier belong to Noord Test B.V. The two shops start with ten delegated and ten self-issued originals respectively in the current week. Each shop chooses whether to try delegated issuance. The two shops share one allowance of ten delegated originals per Amsterdam issue week. Their order books, stock, receipts, credits, consent and payouts stay separate. The company panel provides aggregate quantities. The reference list and CSV show only the currently selected shop's originals, at their company-wide positions. Equal timestamps sort by original number. A damaged linked journal withholds the estimate and delegated issue action until recovery. The self-managed file exercise remains available. The separate commerce server still assumes a unique legal company per receiver. This exercise cannot confer access or combine real accounts.

The synthetic order book starts on Sunday 20 December 2026 on an Amsterdam clock, with nine open shipments and three due that day. It assumes one parcel per order, one warehouse location per line and at most one return ticket per parcel. A local handover, delivery proof, approval checkbox or team role has no external effect. Printed test labels and invoice examples are invalid for shipping or tax. The seller-managed attachment exercise accepts only its own exact sample PDF for that request. Never insert an actual invoice, buyer detail, API key, account or stock file.

The shared market rules calculate receipt weeks, holds and optional original invoice usage. A sample commission and shipping quote are illustrative. Invoice fees and shipping stay outside the payout estimate pending commercial approval. No wallet, legal mandate, public offer, advertising, reward, carrier, support delivery or payment is activated. A shop receives a separate service brief. Buyer messages and private contact data do not enter this desk.

## Catalogue and recovery

Data is in packs. Identity requires SKU, a valid GTIN (including EAN) with all leading zeroes, and the same pack size. Supply synthetic UTF-8 CSV with semicolons, at most 500 records and 64 KiB. Choose the exact header matching your operation.

| Operation | Header | Unchanged |
| --- | --- | --- |
| Prices | `sku;gtin;pack;price` | Current stock |
| Stock | `sku;gtin;pack;stock` | Current price |
| Combined | `sku;gtin;pack;price;stock` | All other terms |

Review changed rows and values first. One invalid or duplicate row blocks the full batch. A physical total below the reserved packs is rejected. Undo is available for the latest successful batch until another action changes that shop. New offers and completed drafts go to review. Featured placement, safety evidence and account status require independent verification.

## Estimating a price

Open an offer and expand the margin calculation. It starts empty. Use the example button or enter every amount for the whole pack in EUR after deducting recoverable VAT. Include packaging in shipping, the expected cost of returns, and any fixed fees in other costs. Select whether percentage commission is charged on the VAT-inclusive or VAT-exclusive price. No rate or allowance is inferred.

The estimate rounds net revenue down to cents and commission up to cents. It compares estimated contribution with the target percentage of net sales. Rounding can change the answer even one cent above the first qualifying price. Every new price is recalculated. The estimate omits any cost the seller did not include. It is separate from invoices, ledger, tax reporting and weekly payouts.

At €24.95 with the explicit sample assumptions the illustrated contribution is €3.41. Copying €26.20 into the price field gives €4.33 on €21.65 net sales. Review and save are still required. Closing clears the cost assumptions. Only the reviewed offer terms enter the local journal. The separate authenticated assistant can save an optional, version-bound proposal with its assumptions only after an explicit request.

## Reconcile a week

Open Finance in a fresh Noord & Co session. The December 23 estimate is €300.12. It includes €34.46 still open from the originally scheduled December 16 and €265.66 due December 23. The €72.36 for December 30 stays in a separate window. The €105.35 reservation is already included. The estimate cannot issue a transfer.

Select the week ending December 6. Four receipts total €155.35. Subtract €15.54 in illustrative commissions and €105.35 in holds. The remaining €34.46 appears with both the original Wednesday and its current estimated date. Choose all weeks to export the summary CSV for this shop. The other shop of the same company has a separate statement. Order counts are distinct within each week. A separate detail exercise is available in the team lab.

The [shared calculation](../../packages/markets/hold-impact.mjs) compares the actual offsets to those needed for prior payments and net credits alone. Its scope is the same shop and company in one simulation. It does not allocate individual tickets to receipts. A released or credited ticket stays in history. The generated CSV contains no order, buyer or ticket identifiers. An exhausted week has no new forecast date.

## Workday and deadlines

The first link opens a review of the most urgent group or request. Safety and privacy alerts stay above it. Later steps still need the same confirmation, scope and eligibility checks. A countdown follows pending handovers, including overdue ones. Pending replies have their own deadline. A completed queue has no countdown. Open cases on the return metric exclude credits and released holds. The full history includes them.

The clock uses elapsed tab time starting at the latest event of the current demo issuer. Switches retain a separate clock per company in this tab. The screen refreshes at calendar and ticket boundaries, including Amsterdam midnight. A refresh never posts a transaction. Reload restores saved actions only. The next documented step is testing real users' first choices, time, missed deadlines and support needs.

## A mixed return

In an untouched Noord & Co session, return both packs on `BV-N-984`. After simulated receipt, choose separate inspections, then the test refund. Use `0206400000224` for each of the two-unit packs. Record a sealed and a damaged one. The daily task keeps the ticket visible until both are checked. A rescan cites its predecessor and cannot clear a safety or privacy alert. The assessment stays on the same shop, including when a second shop shares its issuer.

Each test recommendation is advisory. Scans are matched to the historical sale. A missing or unreadable label is recorded as unknown. A credit, review, dispute or correction never puts goods on sale. The operator supplies sample observations, including title and safety checks. This file cannot check a recall list, sanitize a device, notify anyone or prove custody. There is no warehouse release, second-hand offer or auction here.

## Checks

From this directory use `npm test`, `npm run lint` and `npm run build`. Rebuild before browser checks. The browser scripts require absolute local paths in `PLAYWRIGHT_MODULE`, `AXE_MODULE` and a private empty `BROWSER_EVIDENCE_DIR` per command. Use matching local Playwright engines and `PLAYWRIGHT_BROWSERS_PATH` or set `CHROMIUM_PATH`, `BORVAT_TEST_BROWSER` and `BORVAT_TEST_EXECUTABLE`. No browser downloads are initiated.

- `npm run test:server` exercises the actual loopback server and a damaged journal.
- `npm run test:pages` checks all sections, viewport widths, language direction, button names and axe findings.
- `npm run test:journeys` uses the built file bytes on an intercepted local URL. Chromium writes sample print PDFs. Run `python3 -B scripts/check-print.py "$BROWSER_EVIDENCE_DIR"` with local Poppler, Pillow and zxing-cpp to read them independently.
- `npm run test:files` exercises direct file loading in engines that allow it.
- `npm run test:pricing` checks five languages, missing costs, rounding, different commission bases, keyboard focus, cancellation and retention of reviewed prices only.
- `npm run test:statement` verifies the two due dates in the weekly report, holds and a 20-day transition across calendar boundaries.
- `npm run test:company` checks the allowance across two shops, recovery, local CSV contents and five mobile navigation widths in all five languages.
- `npm run test:focus` checks an earlier service brief, the next handover, a pending check and an unopened invoice in the task list.
- `npm run test:deadlines` uses a paused browser clock before advancing to calendar and hold boundaries. It resumes the clock for accessibility measurement.
- `npm run test:returns` checks the 2 × 2 case, warning retention, stock and privacy controls and a second shop in all five languages.
- `npm run test:ease` records clicks, scans and machine time for identical individual and grouped tasks. Human time and satisfaction need a separate usability study.

WebKit runs the DOM, state, accessibility, network and error checks without the Playwright screenshot helper that injects a style blocked by the file's CSP.
