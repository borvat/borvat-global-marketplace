# Replaying the BORVAT review

## Start with the guide

Extract the entire `BORVAT-Review-V4.zip`. Open `START.html` for Dutch or `START-AR.html` for Arabic in an approved local browser with JavaScript. Keep the two font licences next to the files. The first page links to separate examples for shoppers and merchants. Changes in one example do not update the others. All supplied profiles, conversations and order values are synthetic.

1. In Kompas compare the two offers for the same headphones. Follow the selected merchant, variation, pack and delivered amount. Check both Belgian languages, Germany and France. Return to the guide and try the assistant's alternative for a changed selection.
2. In the seller centre switch shops, review a delivery and compare the amount due with the amount held. Check the original receipt week after a later return. The [seller walkthrough](SELLERS.md) describes the separate registration, stock and shipping exercises.
3. In the receipts desk, check what happens to a €100 payment when a €50 ticket opens and after evidence of hand-in. Use the invoice view to distinguish merchant issuance, delegated originals and later adjustments. See [the calculation notes](RECEIPTS.md).
4. In the conversations example, compare the buyer's private case with the separate request referred by support and with the seller's own case. [The shopper notes](BUYERS.md) also cover assisted search and its limits.

Close the page to end a read-only example. The embedded desktop test is unsigned. No desktop installation, real account or connected service is needed to review these pages. The [earlier guide](../2026-12-15-shopping/REPLAY.md) describes the separate optional developer tools.

## Read the short Arabic version

The [six-page PDF](BORVAT-AR.pdf) can be read separately on a phone. [The HTML source](REVIEW-AR.html) uses the [eight original captures](GALLERY.md) and two existing fonts within the checkout. Open the PDF directly if local file restrictions prevent font loading. The only hyperlinks point to the GitHub draft. No script is needed.

For a new print, keep the same relative paths, wait for the fonts and images, enable background graphics and use the CSS page size of 552 by 864 pixels, with browser headers and footers disabled. The recorded Chromium print used tagged output. It produced six 414 by 648 point pages. The first attempt overflowed page three. The second (`brief-b`) checked the page breaks and screen layouts at 320, 360, 375, 390, 430, 768 and 1024 pixels. A new print can differ in metadata. The verifier checks the exact published print and its HTML source.

## Exercise six synthetic stores together

With Node.js 24 on Linux, macOS or WSL2, extract the inner `BORVAT-Team-Lab.zip` too. In its `BORVAT` folder, read `MERCHANTS.txt` and run `node start-merchants.mjs`. Use separate private browser profiles with the temporary identities printed by the local process. Open the addresses it prints for the market or the workbench. Ports 4175 and 4176 are loopback only. Keep real customer, company and financial information out of this lab.

Stop the process with Ctrl+C and confirm it closed before switching exercises. For the two-shop exercise, run `node start.mjs` in the same folder. The connected examples use temporary state. No live confirmation, shipment, transfer, invoice, seller approval or installation on another system follows.

## Rebuild on an engineering workstation

Start at the repository root in an isolated checkout with the [existing preparation steps](../../../README.md), frozen marketplace dependencies, Node 24, Python 3 and the reviewed local tooling. Use no environment files, hosted accounts or production credentials. Avoid a blanket run of legacy scripts and migrations. Some target external services. Use a private temporary directory and loopback. Supply absolute `PLAYWRIGHT_MODULE` (Playwright Core `index.mjs`), `AXE_MODULE` (`axe.min.js`), `CHROMIUM_PATH` and matching browser binaries in `PLAYWRIGHT_BROWSERS_PATH`.

Run the following sequentially. The lab and packaging scripts share build output paths.

```sh
export NODE_OPTIONS="--import=file://$PWD/scripts/foundation/no-external-network.mjs"
npm run --silent commerce:source-review
npm run --silent current:check
node --test --test-concurrency=2 tests/commerce-server/*.test.mjs
node --test apps/seller-center/tests/*.test.mjs
(cd apps/marketplace && node ./node_modules/typescript/bin/tsc --noEmit)
(cd apps/marketplace && node ./node_modules/eslint/bin/eslint.js . --max-warnings=0)
npm run --silent commerce:package:journeys
OUT="$(mktemp -d)"
chmod 700 "$OUT"
DIST=apps/marketplace/dist
python3 -B -m zipfile -e "$DIST/BORVAT-Review-V4.zip" "$OUT"
KIT="$OUT/BORVAT-Review-V4"
(cd "$KIT" && sha256sum --strict -c SHA256SUMS)
for engine in chromium firefox webkit
do
  BORVAT_TEST_BROWSER="$engine" node scripts/commerce-integration/shopping-review-browser.mjs "$KIT" --journeys || exit 1
done
```

Keep each browser result with its browser and operating system. Firefox and WebKit opened files directly in this laboratory. Managed Chromium used intercepted loopback responses containing the same bytes. A small screen layout check without navigation has zero visits. The checks cannot establish compatibility with every device.

For a separate working order and statement replay, rebuild the connected test shop and its archive. Reserve fresh evidence directories for each case.

```sh
npm run --silent commerce:build:connected-test
npm run --silent commerce:package:lab
for mode in merchants statement-pages return-carrier return-delay support
do
  BROWSER_EVIDENCE_DIR="$OUT/$mode" node scripts/commerce-integration/lab-browser.mjs "--$mode" || exit 1
done
```

The [inventory notes](INVENTORY.md) link the individual PostgreSQL exercises. Each uses its own empty data directory and synthetic roles. Reproduce the [shipping exercise](../../../scripts/commerce-integration/shipping-lab/README.md) with its approved excerpts only. For the native comparison follow the [disposable environment instructions](../2026-12-15-receipts/RUNBOOK.md#native-reproduction-in-a-disposable-laboratory) with the identities recorded in [native.json](evidence/native.json). Keep the upstream sources clean, reserve loopback ports 14306, 17379, 18080 and 18081, and use a new pair of sites per command.

| Profile | Extra options to `scripts/commerce-integration/native-bootstrap.py` |
| --- | --- |
| Original | None |
| Temporary index | `--measure-reads --trial-index --verify-stock-retry --compare-batch-reads --compare-snapshot-reads` |
| Grouped projection | `--measure-reads --trial-grouped-projection --verify-stock-retry --compare-batch-reads --compare-snapshot-reads` |

Keep the default time limits. Never combine both alternatives. Verify temporary index removal, service shutdown, scratch cleanup and upstream identity after each trial. A failed control and a passed diagnostic remain distinct. The independent operating-system identity check remains a separate condition.

## Evidence and reversal

The [command inventory](evidence/commands.json) binds individual observations to source identities and hashes of private logs. It includes exploratory trials, one-off local probes, failed controls and comparisons. A private path variable represents a lab resource, not a file delivered with this repository. Use the committed checks above to reproduce the behaviours. Do not execute the inventory as a script. [The verifier](verify.py) checks published relationships and archive contents without network access.

```sh
python3 -B docs/commerce-integration/2026-12-20-seller-journeys/verify.py
python3 -B docs/commerce-integration/2026-12-20-seller-journeys/verify.py "$DIST/BORVAT-Review-V4.zip"
```

Use the optional archive argument for the specific measured archive. Fresh archives may differ in build metadata. Check each rebuild against its own `SHA256SUMS`. Keep a separate clean checkout of the [recorded base](BASE.md) to compare or reverse a change. Use new disposable data there. Leave the recovery manifest, earlier reviews, original migrations and other branches intact.
