# Reproducing the four-market review

The executable revision is `1774b0bba5f8899f1e37df2a9ec05d379b214718`. Use a fresh detached checkout for the reproduction. The app manifest and lock are already present. Use Node 24, Bun 1.3.13 and Python 3. The evidence includes the [actual runtime versions](evidence/source.json) and [individual commands, working directories, exits, timestamps and hashes](evidence/commands.json).

## Local review for the product team

| File | Opening it | What to expect |
| --- | --- | --- |
| `BORVAT-Demo.html` | Save the whole file, then open it in a browser that permits local HTML and browser storage. | Self-contained shop and demonstration roles, hash navigation. The file can also open `#/discover?country=DE` or `#/?country=BE&lang=fr`. |
| `BORVAT-Local-Shop.zip` | Extract. In `BORVAT` run `node start.mjs` or use `Start-Windows.cmd` with Node 24 installed. Visit `http://127.0.0.1:4173/`. | Same shopping experience with local SSR and browser storage. This is the fallback if a browser blocks the local file. |
| `BORVAT-Team-Lab.zip` | Extract on Linux, macOS or WSL2. In `BORVAT` run `node start.mjs` with Node 24. Leave local ports 4175 and 4176 free. Use `http://127.0.0.1:4175/` and `/workbench`. | Temporary service and separate simulated warehouse and provider journals. Five temporary staff accounts are printed at startup. Ctrl+C clears these databases. |

Follow the package’s `START.txt`. Use an independent browser profile per participant, including the guest buyer. Tabs sharing one profile also share the current identity. Use only the example form data. The connected test checkout requires an email address ending in `.test`. Use `alex@example.test` for the offline checkout too. Never publish a package, reuse its test data or enter customer data. To review a fresh browser-local journey, reset the isolated workbench or clear the browser data for the local document or origin.

### A five-minute walk-through

1. Open the Dutch homepage. Search for `koptelefon`, accept the suggested word and compare the two headphone offers. Switch to `DE`, then `BE`, then choose French without changing destination. Confirm that the basket remains in euros.
2. For a multi-shop basket choose `prd_025` at €19.95 from A and `prd_006` in 30 cm at €29.95 from B. Check the complete total before and after choosing the equivalent bottle from B. A seller change needs consent and the quote holds no inventory.
3. In the team lab start with an empty basket. Choose only the €29.95 pot and the Belgian example address. Confirm the €34.90 total. Keep the guest profile. In another profile use `admin`, simulate payment and refresh. As `demo-b`, pick, pack and dispatch. Use the order timeline, receipt and payment document actions in sequence. Refresh after actions in another window.
4. In the guest order, report a return. The seller acknowledges it, receives the unit, records inspection and posts the test credit. The admin verifies a simulated refund. The seller records the reference. Compare the order summary and fee breakdown. The example supports one return notice for one line per seller per order.
5. Use `demo-c` in another profile, submit the invented shop details, and request a revision from `admin`. Correct, resubmit and review. The product remains absent until the seller also submits the draft headphones and an administrator publishes the offer. Compare three prices in Belgium. `appeals` supplies another administrator for a support appeal.

## Rebuild and run the browser checks

Run from repository root unless noted. Keep all evidence directories outside the repository. Do not supply any credentials or hosted database configuration. The archive commands enforce the test profile. Each full build replaces the current Nitro output. Finish the checks for a profile before building the next one.

```sh
python3 tools/project_memory.py snapshot
(cd apps/marketplace && bun install --frozen-lockfile --ignore-scripts)
npm run commerce:source-review
npm run commerce:test:source
npm run commerce:test:unit
npm run commerce:test:service
npm run commerce:test:delivery
npm run test:integration-journal
npm run foundation:check
npm run test:foundation
npm run test:core-money
npm run test:prototype
bun test apps/marketplace/scripts/buyer-account.test.ts
python3 -B -m unittest discover -s tests/project_memory -v
npm run commerce:test:capacity
npm run commerce:test:capacity -- --flat
```

Install Playwright and axe-core outside the tree. Set `TOOLS` to that directory and `EVIDENCE` to a fresh private folder. The test launcher starts and stops its own loopback servers. Use a locally installed Chromium executable. Do not run the original production migration or remote operator scripts.

```sh
export PLAYWRIGHT_MODULE="$TOOLS/node_modules/playwright/index.mjs"
export AXE_MODULE="$TOOLS/node_modules/axe-core/axe.min.js"
export CHROMIUM_PATH=/usr/bin/chromium
npm run commerce:build:default
node scripts/commerce-integration/http.mjs default
npm run commerce:build:connected-test
npm run commerce:package:lab
BROWSER_EVIDENCE_DIR="$EVIDENCE/connected" npm run commerce:test:connected
BROWSER_EVIDENCE_DIR="$EVIDENCE/lab" npm run commerce:test:lab
npm run commerce:build:isolated
node scripts/commerce-integration/http.mjs isolated
npm run commerce:package:local
BROWSER_EVIDENCE_DIR="$EVIDENCE/shots" npm run commerce:test:browser
BROWSER_EVIDENCE_DIR="$EVIDENCE/local-evidence" npm run commerce:test:local
BROWSER_EVIDENCE_DIR="$EVIDENCE/eu" npm run commerce:test:markets
npm run commerce:build:portable
BROWSER_EVIDENCE_DIR="$EVIDENCE/portable" npm run commerce:test:portable
```

The packages are under `apps/marketplace/dist`. Firefox and WebKit use `BORVAT_TEST_BROWSER=firefox` or `webkit`, their installed Playwright modules and a separate evidence directory. Use `BORVAT_TEST_EXECUTABLE` to select a particular compatible engine binary. The single-file test fulfils one loopback browser request directly from the built bytes. All additional requests are blocked and checked. Chromium runs offline. Firefox and WebKit need browser navigation enabled while fulfilling that document, then switch offline. This proves the file contents and application path, with direct `file:` opening still browser dependent. The older local WebKit 26 attempt aborted in its runtime. WebKit 27.2 was exercised using Playwright 1.66.0. There is no Safari hardware claim.

`evidence/commands.json` uses `$TOOLS`, `$WORK`, `$REPO`, `$BASE` and `{out}` for machine paths. Logs remove terminal formatting, trim trailing blank lines and replace local paths. Build logs are gzip compressed. Each command carries the SHA-256 of the original combined output and of the retained log. Empty output has a zero-length log. No full local ESLint JSON is published because it embeds unrelated file contents. The comparison stores counts, hashes and the targeted paths. File checksums identify the specific delivered packages. ZIP timestamps and generated IDs can change when rebuilt.

Run `npm run source:check`, `npm run source:require-complete` and `npm run stage:status` separately to observe the historical holds. Run the complete app ESLint command in the evidence to see the outstanding baseline. Do not convert their nonzero exits into release approval. The current evolution review is a separate contract. Its [test](../../../tests/commerce-source/review.test.mjs) exercises accepted records and refusals in a temporary directory.

## Native rehearsal

This additional path is for an engineer with the two pinned private source checkouts and a fresh isolated Linux runtime. The lab ZIP does not need these systems.

| Dependency | Recorded input |
| --- | --- |
| WMS | [borvat/surooh-commerce at 582469d](https://github.com/borvat/surooh-commerce/commit/582469d37d4ff3f920e009bdd9cfe9ce5a5fe2f0) with its own frozen browser dependencies |
| Accounting | [borvat/surooh-accounting at a2ba7f8](https://github.com/borvat/surooh-accounting/commit/a2ba7f813561147ef6ea61c4cf3dc93e70ce0714) with `surooh_accounting/native_lab/api.py` |
| Frappe | v16.52.0, `frappe.tar.gz` SHA-256 `34087f9c8ea018ac79011ee95863c6b57bce6bc19e923b1545723b3ab994268e` |
| ERPNext | v16.52.0, `erpnext.tar.gz` SHA-256 `cfd1e3d4495a4e70e333a42aec1689552143dc6fc57faac5329cadef08dbc810` |
| MariaDB | `mariadb-11.8.9-linux-systemd-x86_64.tar.gz` SHA-256 `32f8871a2aa38b36aa418b7f4abc6fc0c6ef1ba5a45798cacb2afa52c8a6113b` |
| Redis | Debian Redis 7.0.15 in the isolated runtime |
| Python | 3.14.8 in a private `erpnext-venv`, Frappe and ERPNext installed from their verified trees, Accounting on the import path |

The pinned WMS bootstrap checks the test marker, clean component sources, available ports and exact archive members. Use a new private runtime with `.synthetic-only`, `src/frappe-16.52.0`, `src/erpnext-16.52.0` and both matching tar archives under `src`. Place the verified MariaDB tree under `src` and the local Redis binary and libraries under `native/usr` as specified by the pinned bootstrap. Install native libraries and the verified Python dependencies in that isolated environment. The Python package list is not a fully reproducible platform image. Use only synthetic sites created by this runner. Reserve loopback ports 14306, 17379, 18080 and 18081. Prefer running this suite alone.

```sh
npm run commerce:build:connected-test
python3 tools/project_memory.py snapshot
PYTHONDONTWRITEBYTECODE=1 python3 -B scripts/commerce-integration/native-bootstrap.py \
  --wms-root "$WMS" --accounting-root "$ACCOUNTING" --runtime-root "$RUNTIME" \
  --bun "$(command -v bun)" --browser-node "$(command -v node)" \
  --browser-executable "$CHROMIUM_PATH" \
  --playwright-module "$TOOLS/node_modules/playwright-core/index.js" \
  --output "$EVIDENCE/native-fresh"
```

The output directory must be new. The composition adds BORVAT’s installer to a disposable run without editing either upstream checkout. Local-only test receiver code uses a synthetic WMS command contract. A worker must load the same test app. Stock references and payment entry names are never proof of a provider transfer. One server exercise uses a combined test order. Native shipping checks use individual sellers with two explicit non-stock service codes. Six regional SSR combinations, one Dutch mobile browser path and four destination price cases are distinct pieces of coverage.

### Failure history and review boundaries

- An initial native worker import failed. The local installer now supplies the same test application import path to the spawned interpreters. A fresh run, including a browser, completed after the change.
- In another run the upstream React browser case timed out after a reload. A subsequent attempt encountered a still-busy local port. No timeout was extended or assertion removed. A clean run on `e8e2bb2` passed, followed by the recorded executable revision.
- A local storefront test initially saw a second build on the same fixed port. Each unbundled harness now uses the bound loopback port announced by its own Nitro process. Tests ran concurrently against separate builds and the final complete isolated suite was repeated.
- The WMS runner reports OS identity isolation as blocked. The local sites run in a single disposable environment. MariaDB emitted record-change diagnostics during testing. The installed header maps 123 to `HA_ERR_RECORD_CHANGED`. Counts and the source header fingerprint are included in the native summary. The assertions check final balances, documents, reservations, replay and cleanup. Correlating every diagnostic to its transaction remains a production qualification item.
- Keep raw site, process, request and worker logs private. Only seller-neutral test identifiers, allowlisted evidence and checksums are retained. A successful local run cannot certify a different ERP version, live stock, hosted credentials, shared production sites, a PSP, actual shipment or legal compliance.

## Integrity

From this directory, run `sha256sum --check SHA256SUMS` on Linux or `shasum -a 256 -c SHA256SUMS` on macOS. The evidence source deliberately precedes these documentation files. Restore a previous working state using the named Git base. No live data rollback is required.
