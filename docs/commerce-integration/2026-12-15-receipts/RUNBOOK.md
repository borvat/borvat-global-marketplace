# Follow a question or a receipt

Keep all data fictional. The browser files work without an account. The separate team archive runs on loopback. Neither contacts a bank, synthesizes a legal invoice or talks to an external carrier. Keep work on the review branch.

## Try it without a server

1. Extract the privately supplied `BORVAT-Review-V2.zip` in full. Open `START.html` and choose **Volg de uitbetaling** under **Waarom deze woensdag?**. Alternatively, open `BORVAT-Receipts.html` directly. For Arabic review use `START-AR.html` or `BORVAT-Receipts-AR.html`. The country and language controls are available inside each file. The four receipt guides cover Dutch, French, German and Arabic.
2. On **Uitbetalingen**, look for the yellow **Waarom deze woensdag?** button under the forecast. Click it or focus it and press Enter. Focus moves to the disclosure. Read the date on which the buyer took possession, the Sunday that ends the week and the second Wednesday. Inspect the later report and the hypothetical Monday handover. The original amount is unchanged. The order link opens the associated example. Escape closes it.
3. With the example unchanged, twenty new orders contribute €100. A €50 return on an earlier paid order leaves €50. A further €10 lacks proof of handover. Changing just one €5 parcel's receipt from Sunday 6 December to Monday 7 December would leave €45 for 16 December and €5 for 23 December. A late report alone leaves €50 on the 16th.
4. Use **Rekenhulp** for other quantities, an earlier transfer, a dispute or a return on day 20. The example is independent of the connected shop. Reload to clear the local exercise. The [existing seller walkthrough](../2026-12-14-merchants/RUNBOOK.md) also covers the scanner, price changes, historical invoice issuer and buyer flows.

## Review an invoice week

1. Choose **Bekijk de 20 facturen** on `START.html` to go straight to the example. Alternatively open `BORVAT-Merchants.html`, or its `-AR` entry. Use the first shop and choose **Facturen**. In the connected profile use `demo-a`. Review **23–29 November 2026**. The first ten of twenty originals cost zero, the next ten are seven cents each and the following one would be seven cents.
2. Expand **Controleer het bedrag per factuur**. Select **Alleen facturen met kosten**. Number 11 should now be first, with the week still at €0.70. Select a row to inspect the corresponding order. There is no buyer address on the fee file. Clear search and the checkbox to get the complete weekly CSV. Import as comma-delimited UTF-8. Divide the integer `preview_cents` by 100 for euro amounts. A week with no issues has no file.
3. Expand **Bekijk alle schijven** or its translation. Try 1,001 originals. The calculation reads €33.57 and does not change usage. Change only the issuer for future sales. The old originals keep their source. A credit or a second download adds no fee. The customer handover and the €50 example remain unchanged.
4. Open `BORVAT-Invoices.html` or `BORVAT-Invoices-AR.html` for the separate [owner worksheet](INVOICES.md). Use actual aggregate assumptions only when authorised. All starting numbers are fictional. Compare 40 originals in one week with four weeks of ten. Try an average cost of €0.0182 for 120 originals plus 12 cost-bearing credit notes. Read the warning about the last band. The print button prints the current illustration. Reset restores the example.

To rebuild the worksheet outside the source tree, set `OUT` to a new private workspace. Browser dependency paths are described below.

```sh
STUDY=docs/commerce-integration/2026-12-15-receipts/invoice-study
node --import ./scripts/foundation/no-external-network.mjs --test "$STUDY/model.test.mjs"
node --import ./scripts/foundation/no-external-network.mjs "$STUDY/build.mjs" "$OUT/study"
BROWSER_EVIDENCE_DIR="$OUT/study-browser" node "$STUDY/browser.mjs" "$OUT/study"
node --import ./scripts/foundation/no-external-network.mjs scripts/commerce-integration/invoice-volume.mjs
```

## Compare the views of a private conversation

Open `BORVAT-Conversations.html` or `BORVAT-Conversations-AR.html`. Select a step and switch between buyer, BORVAT, merchant and the other shop. Compare a question resolved by BORVAT, a separate consultation, and private help with a merchant's settlement. The portable files replay 11 steps in five languages from the service. They contain only fictional examples. Everyone who has the file can inspect all the scenarios.

For an actual exchange in the isolated lab, extract the **V2** nested `BORVAT-Team-Lab.zip`. Use Node.js 24 and run `node start-merchants.mjs` from its `BORVAT` folder. Use a separate browser profile for each participant. Tabs in the same profile share a session. The printed logins belong to this temporary lab. Keep them out of messages and screenshots.

1. As a guest open `http://127.0.0.1:4175/product/prd_001?country=BE&lang=fr&offer=demo-offer-1&sku=sku-prd_001`. Choose the offer for the first shop. Open its question form and ask whether the table can stay on a covered terrace in winter. Leave out links, numbers and contact details.
2. Visit `http://127.0.0.1:4175/workbench` separately as the operator and as shops `demo-a` and `demo-b`. Before referral only the operator should have the question. The operator can reply or request a check. Try switching audiences and copying the original. Use a fresh brief and confirm.
3. Answer from `demo-a`. Review both conversations in the service desk. Send a new answer to the buyer. Check `demo-b` remains empty. Open the buyer's questions under **Mijn BORVAT**, or revisit `/requests?country=BE&lang=fr&view=questions`. Refresh, read and close. Check both the header and the pending total. Opening a general question instead will leave the operator with no referral action.
4. As a merchant, open merchant help without selecting an order. Ask about a catalogue issue. Enter a sample GTIN with a valid check digit in its own field and confirm the digits on the operator's side. Enter on a scanner must never send a message. The invited shop `demo-g` can request account assistance. No real product record changes.
5. To examine an order case, use the default `node start.mjs` in a fresh run, place a fictional order with a `.test` address, and use the case form on that order. Keep the buyer profile open. Do not send a real email or enter real personal data. See [the boundary and failure checks](SUPPORT.md).

## Compare the two receipt decisions in the team lab

Extract the nested `BORVAT-Team-Lab.zip` into a separate directory. Keep ports 4175 and 4176 free. Use Node.js 24 and a private computer. In the extracted `BORVAT` folder run

```sh
node start-merchants.mjs --receipt-review
```

Keep the terminal open. Temporary logins are shown there. Do not copy them into reports. Open `http://127.0.0.1:4175/workbench` in separate browser profiles for each role. Add `?country=BE&lang=fr` for French in Belgium or `?country=NL&lang=ar` for Arabic.

| Role | Exercise | Expected result |
| --- | --- | --- |
| First merchant | Sign in as `demo-a` and inspect the receipt under review | The affected shop has no new payable estimate. The €50 hold remains identifiable. |
| Second merchant | Sign in separately as `demo-b` | The other shop's disputed parcel and customer are absent. |
| Independent operator | Sign in with an admin login, compare the two times and Wednesdays. Choose the correction and confirm. | Both alternatives are signed observations. There is no preselected answer or field to type a date. |
| First merchant | Refresh Payouts and follow the receipt | €45 on 16 December, €5 on 23 December. The original receipt is still visible. |
| Independent operator, fresh exercise | Stop with Ctrl+C, restart with the same flag, retain the first time and refresh as the merchant | €50 on 16 December and none moved to 23 December. |

A stale submission receives a conflict. After a lost response, reload to check the decision before doing anything else. Do not run two labs together. Stopping the lab removes its temporary state. Running `node start-merchants.mjs` without the flag restores the six-shop exercise. The default `node start.mjs` keeps the two active shops and invitation.

## Rebuild and replay

From the repository root, use Node 24, Bun 1.3.13 and the unchanged, frozen Bun lock in `apps/marketplace`. Prepare dependencies as described in the [root guide](../../../README.md). Leave all environment and secret files absent. Use the existing no-external-network preload and the explicit test profiles. Avoid the historical migrations, live backend and account creation suites.

```sh
npm run commerce:build:receipts
npm run commerce:build:merchants
npm run commerce:build:conversations
npm run commerce:build:connected-test
# Let any preceding lab exit first. The package checks need 4175 and 4176.
npm run commerce:package:lab
npm run commerce:test:service
npm run commerce:test:delivery
npm run commerce:test:settlement
npm run commerce:test:receipts
NODE_OPTIONS="--import=file://$PWD/scripts/foundation/no-external-network.mjs" npm run commerce:test:unit
```

Generated files are in `apps/marketplace/dist`. Archive any package under test before switching build profiles. Browser checks use Playwright Core on disk. Set `PLAYWRIGHT_MODULE` to its absolute `index.mjs` path, `AXE_MODULE` to `axe-core/axe.min.js` and `CHROMIUM_PATH` to a local Chromium executable. Use a fresh private `BROWSER_EVIDENCE_DIR` for **each** run. The [command record](evidence/commands.json) identifies the observed environment. Browser engines need their corresponding installed binaries and system libraries.

```sh
BROWSER_EVIDENCE_DIR="$OUT/files" npm run commerce:test:receipt-files
BROWSER_EVIDENCE_DIR="$OUT/path" npm run commerce:test:receipt-path
BROWSER_EVIDENCE_DIR="$OUT/merchants" npm run commerce:test:merchants
BROWSER_EVIDENCE_DIR="$OUT/conversations" npm run commerce:test:conversations
BROWSER_EVIDENCE_DIR="$OUT/questions" npm run commerce:test:questions
BROWSER_EVIDENCE_DIR="$OUT/help" npm run commerce:test:support
BROWSER_EVIDENCE_DIR="$OUT/change" npm run commerce:test:shop-change
BROWSER_EVIDENCE_DIR="$OUT/review" npm run commerce:test:receipt-review
BROWSER_EVIDENCE_DIR="$OUT/loss" npm run commerce:test:receipt-loss
BROWSER_EVIDENCE_DIR="$OUT/lab" npm run commerce:test:lab
BROWSER_EVIDENCE_DIR="$OUT/shops" npm run commerce:test:lab -- --merchants
BROWSER_EVIDENCE_DIR="$OUT/connected" npm run commerce:test:connected
```

Use `BORVAT_TEST_BROWSER=firefox` or `webkit` for direct-file playback of the first four exercises. Chromium serves the exact document bytes on an intercepted local URL and runs automated axe checks. Playwright's browser accessibility scans have limited coverage. A screen-reader user and native speakers should assess the connected workflow before expanding it.

For the comparison set `PRIOR` to the earlier merchant distribution directory. Use the earlier Dutch entry whose hash is recorded in [the browser results](evidence/browser.json).

```sh
BROWSER_EVIDENCE_DIR="$OUT/prior" node --import ./scripts/foundation/no-external-network.mjs \
  scripts/commerce-integration/receipt-browser.mjs "$PRIOR/BORVAT-Merchants.html" --baseline
```

## Rebuild the private menu

Use an empty staging directory. Add the eight standalone pages, the reviewed team archive and the 13 private printed guides in the [file list](guide/package.py). These PDFs are separate from the builds. Their recorded page counts, sizes and file hashes are in [the browser results](evidence/browser.json) and [the handout inventory](evidence/kit-v2.json). Only use reviewed fictional examples. The package script takes the expected lab digest as a separate input, refuses to overwrite an existing destination and checks all extracted bytes.

```sh
GUIDE=docs/commerce-integration/2026-12-15-receipts/guide
node --import ./scripts/foundation/no-external-network.mjs "$GUIDE/build.mjs" "$OUT/staging"
python3 -B "$GUIDE/package.py" "$OUT/staging" "$OUT/review" "$LAB_SHA256"
BROWSER_EVIDENCE_DIR="$OUT/menu-browser" node "$GUIDE/browser.mjs" "$OUT/review/BORVAT-Review-V2"
```

The archive digest in this report identifies the exact handout delivered. Rendering, fonts, browser versions and ZIP compression can change bytes on a rebuild. Inspect the new result before distributing another version.

## Native reproduction in a disposable laboratory

Read the [native observations and limitations](NATIVE.md) and [previous setup](../2026-12-14-merchants/NATIVE.md) first. Require pristine pinned upstream checkouts, the original private synthetic runtime with its marker, an isolated database per run, the compiled connected shop, the original required local tools and a new protected output path. Never repoint this harness at an existing service. The [package identity](evidence/package-v5.json) binds the V2 handout server to trials 10 and 11. Use the CommonJS Playwright entry for the upstream wrapper. Check the four loopback ports and allow old sockets to clear. Let the other browser suites finish to reproduce trial 11.

```sh
python3 -B scripts/commerce-integration/native-bootstrap.py \
  --wms-root "$WMS" --accounting-root "$ACCOUNTING" --runtime-root "$RUNTIME" \
  --bun "$BUN" --browser-node "$(command -v node)" \
  --browser-executable "$CHROMIUM_PATH" --playwright-module "$PLAYWRIGHT_CJS" \
  --output "$OUT/native" --measure-reads --trial-index --verify-stock-retry
python3 -B scripts/commerce-integration/summarize-native-reads.py "$OUT/native/borvat-read-window.jsonl"
```

Remove all three opt-ins for a control. Use only `--measure-reads` for a probe. Each run uses fresh sites. Compare by returned order count. Keep the unmodified browser timeouts. Review the case files and shutdown receipts even when the process exits zero. Protect the private output, which can include local test credentials. Share only redacted aggregates. Never promote the optional index or catch a timeout by weakening an assertion.

## Rollback and integrity

- Offline, close the files. For the connected lab, stop the owner process with Ctrl+C and confirm its listeners have closed. The backup exercise restores a separate marked copy, checks integrity and foreign keys, retains the pending decision and requires a new in-memory key binding.
- The index experiment checks the original-column digest and removes the added index and virtual column in a finalizer. A failed cleanup disqualifies that run. Discard its private fixture and start fresh. The baseline upstream application and schema are unchanged.
- For an earlier application, build a separate checkout of `6b4c56979b5c703bf1748e89e03d4c7b926b6c9d` with new test data. Never open a corrected database with the previous reader. Preserve the mandate and evidence. Use reviewed reversal commits if needed. No reset of shared history or production migration is part of this exercise.
- Run `python3 -B docs/commerce-integration/2026-12-15-receipts/verify.py` to check the archived results. Append the extracted `BORVAT-Review-V2` directory or the private archive path to validate the distributed bytes. This check is read-only and does not execute content in the handout.
