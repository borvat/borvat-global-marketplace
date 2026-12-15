# Try the BORVAT seller centre

The exercises use fictional companies, products and events. Keep all profiles on a private computer. Use separate browser profiles for different people. Test data can be discarded. The warehouse, accountancy and carrier in the **team archive** are simulations. The [separate native run](NATIVE.md) uses local ERPNext sites.

## Try the complete review kit

The private handover also contains `BORVAT-Pilot.zip`. Extract the whole folder and open `START.html` inside it. Leave the relative paths intact. Dutch is selected initially. Switching country and language opens the corresponding calculator, basket, shop and 50-second walkthrough. The language selector also highlights the matching written guide. The French guide covers Belgium and France.

The four sheets in `BORVAT-Werkblad.xlsx` contain proposed prices, receipt groups, a reference calendar and the anonymous exercise. Only the yellow cells need editing. Start with `Ontvangst` and change C6 and C7 to 15 and 5. The table shows €25 for each Wednesday. The worksheet represents one open hold before earlier payments. Use the shop calculator to model a release, a dispute or intervening transfers.

The [participant instructions](PILOT.md) describe the six rounds. The workbook starts with no observed participants. The `Voorbeelden` folder contains seven matching CSV examples. Import them as UTF-8 with commas as separators. Monetary fields ending in `_cents` use integer euro cents. The worksheet, calculator and team lab have separate data.

The [companion record](evidence/review-kit.json) identifies the privately supplied files. The six application distributions can also be built independently. Run `python3 -B docs/commerce-integration/2026-12-14-merchants/verify.py` from the repository root. To verify an extracted copy, append its folder path. The checker also recognises a directory containing only the six application distributions.

### Reopen the extracted kit

The [index check](check-index.mjs) verifies all 27 files before and after browsing. It opens `START.html` in each of seven regional and language settings. It checks the 17 distinct link targets, four screen widths, and navigation to the merchant, basket and storefront files. The browser does not run a video, launch a server or open a spreadsheet. The other checks cover those formats separately.

From the repository root set `KIT` to the extracted `BORVAT-Pilot` directory. Use the [local browser settings](#browser-versions-and-timeouts), including `AXE_MODULE` for Chromium. Pick a new, private destination in an existing directory outside the review and kit for each browser run.

```sh
node --import ./scripts/foundation/no-external-network.mjs \
  docs/commerce-integration/2026-12-14-merchants/check-index.mjs "$KIT" "$OUT/new-index-check"
```

The index check compares the recorded list of actions and their target files with the new result. It requires the private kit identified in the review. The [offline verifier](verify.py) can also read the archived evidence without an installed browser or private kit.

## Choose a starting point

| What you want to check | Open or start | First action |
| --- | --- | --- |
| Weekly settlement | `BORVAT-Merchants.html` | Choose a receipt date in Rekenhulp. |
| Arabic reading order | `BORVAT-Merchants-AR.html` | Inspect the same calculation with Arabic numerals and right-to-left labels. |
| Buyer choices | `BORVAT-Basket.html` | Compare the three-item basket. Confirm a change and undo it. |
| Full storefront | `BORVAT-Demo.html` | Choose a country and inspect the same product across sellers. |
| Multiple roles | `BORVAT-Team-Lab.zip` | Extract completely, then start the six-shop exercise below. |
| Standard local store | `BORVAT-Local-Shop.zip` | Extract and follow its included guide. This profile is independent of the team archive. |

The individual HTML examples open locally in a modern browser. Download the file and open it directly if the file viewer suppresses JavaScript. The browser may keep a local test cart. The basket exercise has a different key from the main demo. Use a fresh browser profile for the initial sample. The calculator starts over on reload. It has no connection to the team lab.

Dutch is the starting language. Choose the Netherlands, Belgium in Dutch or French, Germany or France. English and Arabic are optional views. All prices use EUR. The server exercise starts near noon Amsterdam time on Monday 14 December 2026. Clock time then advances. An exact boundary can be replayed in the calculator without changing an operating system clock.

The seller file opens in Dutch by default. To start directly in another market, append `#nl-BE`, `#fr-BE`, `#de-DE` or `#fr-FR` to the file address. The language selector works without a link. The separate Arabic file starts with right-to-left labels. The examples use Amsterdam time even on a device outside Europe.

## Check the Wednesday rule in one minute

The app uses the time the customer takes possession of a parcel. It closes the week on Sunday and shows the second Wednesday after that Sunday. Verify these observations under **Rekenhulp**.

| Try | Expect |
| --- | --- |
| 20 × €5 delivered Sunday 6 December | €100 belongs to Wednesday 16 December before any hold. |
| Keep a €50 open return on an older paid order | €50 remains for 16 December. |
| Move the receipt to Monday 7 December | The original week changes. The €50 remaining belongs to Wednesday 23 December. |
| Package still at the pickup point | No receipt date and no assigned Wednesday for that parcel. |
| Back on 6 December, move five receipts to the following Monday | The first €75 funds the €50 hold. €25 remains for 16 December and €25 for 23 December. |
| Compare day 19 to day 20 for an unreturned item | The rehearsal records earlier Wednesday payments and makes €50 available again once. |
| Change day 20 to in transit or disputed | The €50 remains reserved. |
| Switch to a confirmed refund | The final debit replaces the reservation. It cannot consume €50 twice. |

In the December example an older €50 order was already paid out on 2 December. The return opens 10 December at noon. Its quiet deadline is 30 December at noon in Europe/Amsterdam. Release means available for reconciliation. The demonstration does not instruct a bank. An amount that exceeds proceeds appears as a shortfall for this shop.

Open **Uitbetalingen**. Search by an order, parcel or return reference. For a late report, compare the customer receipt date and report time in the result. Inspect the weekly detail and export the calculation as CSV. In the calculator, order `TEST-A-1001` illustrates a Sunday handover reported on Monday. The separately labelled order-date sales report answers a different question about what was ordered during a period.

**Try three tasks without a server.** In the same file open **Picklijst** and count two packs of `2098406000050`. Look up that EAN under **Artikelen** and change the fictional shop at the top to compare availability. In **Facturen** choose the seller route for future orders, confirm and look up `TEST-A-1000`. Its document still uses the delegated route. Reload the file to discard all choices. The two-column price proposal, independent approval and simultaneous worker exercise require the team lab.

## Work through a day with six shops

For observed sessions use the [four merchant tasks](PILOT.md) first. Keep the following walkthrough available for help after recording each independent attempt.

1. Extract `BORVAT-Team-Lab.zip` and enter its `BORVAT` folder. Use Node.js 24 on Linux, macOS or WSL2. Keep local ports 4175 and 4176 free. Run a single exercise at a time.
2. Run `node start-merchants.mjs`. The longer form is `node start.mjs --merchants`. The ordinary `node start.mjs` profile still starts two active shops and an invitation.
3. Keep the terminal open. It prints temporary local logins. Use separate browser profiles so each role keeps its own session. Do not copy login values into reports. Stop with Ctrl+C. Each new launch creates fresh local databases.
4. The buyer starts at `http://127.0.0.1:4175/`. Belgium in French is `/?country=BE&lang=fr`. For Germany and France use `/?country=DE` and `/?country=FR`. Use `/workbench` on the same origin for a merchant or operator. Optional Arabic is `/workbench?country=NL&lang=ar`.

### Seller

- Sign in as `demo-a`. **Vandaag** shows a return and a preparation task. Compare the €50 expected amount with the €10 order still awaiting receipt. The €5 net example uses a zero fixture fee and included shipping for this destination.
- In **Picklijst**, scan `2098406000050` followed by `02098406000050`. Both address the same single pack. The check count reaches 2 of 2. Open the order to confirm warehouse actions separately. The count resets when a second worker changes the underlying pick list. Export a product-grouped CSV if needed.
- Under **Artikelen**, look up the same SKU. The example starts with 28 available units. Use **Prijzen aanpassen** and paste the following two lines without a heading. A tab works as the separator too. Preserve identifiers as text in spreadsheets.

```text
2098406000050;5,35
sku-prd_015;71,99
```

- Check changes from €5.00 to €5.35 and €69.95 to €71.99. Submit the proposal. Review in another profile as `admin`. Refresh as the seller. Existing orders retain their earlier prices. Duplicate EAN and GTIN representations for the same offer must be resolved first. Work in groups of up to 50 offers. The longer versioned CSV workflow remains available.
- **Facturen** shows the pinned test source for existing orders. Change the choice for future orders only after reading and confirming it. Look up a prior document afterwards. Its source stays fixed. The printable or downloadable TEST evidence is illustrative. It is not a legal VAT invoice.

### Operator and second shop

- Sign in as `admin`. Inspect the six rows for the same Wednesday. Follow the return in the first shop. Simulate handing the return to a carrier. Confirm that the hold remains visible. This does not constitute a native receipt of returned goods.
- Continue the €10 preparation order through warehouse steps, invoice, and collection of payment. Follow its parcel event sequence through arrival at a pickup point. Refresh the seller view. The customer has yet to collect it. The Wednesday is still empty.
- Record customer collection on 14 December. The €10 belongs to the 30 December week. The 16 December amount remains €50. A merchant cannot set a backdated carrier time through the interface.
- Open `demo-b` in a third profile. Compare its independent balances and stock. Being able to use the same physical warehouse does not grant another shop access to sales, tax documents, returns or claims. `demo-g` still requires approval.

### Buyer

Open the separate basket example. It starts with a bottle, headphones and a planter across two sellers at €120.85 with standard delivery. Compare €116.35 after saving €4.50 and €123.85 for the earlier example with one seller. Review each seller, pack, delivery estimate and shipping fee before accepting. A single seller may send more than one parcel. Undo a switch before trying the next one.

The connected Belgian comparison also checks a delivery cutoff change while the review is open. An out-of-date promise requires another review. The buyer keeps the original selection until the fresh choice is confirmed.

## Verify six prices for the same barcode

Keep the six fictional sellers open in separate browser profiles. Look up the bottle using either `2098406000050` or `02098406000050`. All six refer to the same product. Each offer has its own owner, price and available stock.

| Seller | Units | Before | Proposal | Outcome | Buyer price |
| --- | ---: | ---: | ---: | --- | ---: |
| BORVAT Direct | 28 | €5.00 | €5.35 | Approved | €5.35 |
| Riet & Klei | 12 | €20.95 | €19.95 | Approved | €19.95 |
| Atelier C | 6 | €5.05 | €5.10 | Approved | €5.10 |
| Haven & Huis | 7 | €5.25 | €5.30 | Approved | €5.30 |
| Eikenhof | 8 | €5.45 | €5.50 | Declined for a price check | €5.45 |
| Fleur Maison | 9 | €5.65 | €5.70 | Withdrawn by the seller | €5.65 |

The first seller uses the two rows from `Prijzen!A8:B9`. This also changes the headphone offer from €69.95 to €71.99 on approval. Until review, all six original bottle prices remain visible. The buyer can choose each offer on the same product detail page at `/product/prd_025`. The table shows item prices. Standard delivery and the resulting delivered price are displayed separately. After the decisions the prior orders, pick list, units, holds and transfer history should still match the starting state.

To repeat the [automated comparison](six-shops.mjs), use the private kit and an unused pair of local ports 4175 and 4176. From the repository root, point `PLAYWRIGHT_MODULE` at the installed Playwright entry and `CHROMIUM_PATH` at Chromium. Set `KIT` to the absolute directory containing both the team archive and workbook.

```sh
node --import ./scripts/foundation/no-external-network.mjs \
  docs/commerce-integration/2026-12-14-merchants/six-shops.mjs "$KIT"
```

The script requires the original hashes. It reads and formats the two workbook rows using Python 3, then fills the seller form as tab-separated text. A reviewer accepts or declines each proposal individually. An anonymous buyer selects each offer on a phone-sized page in five regional settings. To run Firefox or WebKit, follow the corresponding browser environment in the [commands](evidence/commands.json) including `BORVAT_TEST_BROWSER` and the browser-specific installation. Run one team lab at a time. Each one discards its data when it exits.

## Engineering replay

Use the repository's pinned app dependencies, Node 24, Bun and the isolated commands. The [command record](evidence/commands.json) lists working directories, environment arguments, times, expected exits and output hashes. Replace `{out}` with an empty private output directory and set `TOOLS` to a local tool installation. Tests do not require a cloud database or a real service account.

```sh
npm run commerce:test:service
npm run commerce:test:unit
npm run commerce:test:settlement
npm run commerce:test:combinations
npm run commerce:build:merchants
npm run commerce:build:basket
npm run commerce:build:portable
npm run commerce:build:connected-test
npm run commerce:package:lab
```

### Browser versions and timeouts

The [replay history](evidence/browser-retries.json) lists earlier runs that missed a browser deadline and links the reruns to the command record by output hash. The initial schedule used two workers for independent test commands. For a replay use one command at a time, keep the original build in place and assign an empty evidence directory to each run. A test may use multiple pages internally. Keep its assertions and per-action timeouts in place.

For commands containing `CHROMIUM_PATH=$BORVAT_QA_CHROMIUM`, point `BORVAT_QA_CHROMIUM` at Playwright 1.56.1's Linux x64 Chromium headless shell 1194 (141.0.7390.37). The executable used here has SHA-256 `6c82af1bb96955970f0ff50884bcbd75f200222414dc136076ada667bf4628d1`. For example, in a separate local installation of the matching Playwright package the install command is `node "$TOOLS/node_modules/playwright/cli.js" install chromium-headless-shell`. Locate the executable in that installation's browser directory, then set its absolute path. Other Chromium command records point explicitly to the installed system browser. The two binaries have separate results. Firefox used Playwright 1.56.1 and WebKit used Playwright 1.66.0 with browser build 2405. The first series of [native warehouse checks](NATIVE.md#warehouse-browser-and-timing) used the system browser. The [additional run with the packaged server](NATIVE.md#recheck-with-the-packaged-server) selected headless shell 1194 and kept the same test limits.

Artifacts are in `apps/marketplace/dist`. Test command examples follow. Supply the local Playwright module, browser and axe-core paths using the environment variables in the command record. Use separate output folders for each test. Keep the compiled connected output intact until its HTTP, native and packaging tests have finished. The default and isolated builds both replace that output directory.

```sh
BROWSER_EVIDENCE_DIR="$OUT/desk" npm run commerce:test:lab -- --merchants
BROWSER_EVIDENCE_DIR="$OUT/lab" npm run commerce:test:lab
BROWSER_EVIDENCE_DIR="$OUT/merchant-file" npm run commerce:test:merchants
BROWSER_EVIDENCE_DIR="$OUT/basket-file" npm run commerce:test:basket
BROWSER_EVIDENCE_DIR="$OUT/portable" npm run commerce:test:portable
node docs/commerce-integration/2026-12-14-merchants/layout-replay.mjs apps/marketplace/dist/BORVAT-Merchants.html "$OUT/new-layout-run"
node docs/commerce-integration/2026-12-14-merchants/device-clock.mjs apps/marketplace/dist/BORVAT-Merchants.html "$OUT/new-device-check.json"
```

The [native instructions](NATIVE.md) require additional pinned local sources and a disposable runtime. After the connected work use `npm run commerce:build:default` with `node scripts/commerce-integration/http.mjs default` to verify the hold. Then run `npm run commerce:build:isolated` and `npm run commerce:package:local` for the separate private store. The regular browser, local ZIP and market checks cover the isolated profile. No command in this walkthrough deploys an application.
