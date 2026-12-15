# Try the shopping review privately

15 December 2026 · [Review](REPORT.md) · [Integrity record](evidence/review.json) · [Scope and limitations](ASSISTANTS.md)

## A three-minute buyer review

1. Extract `BORVAT-Review-V3.1.zip` into a new folder. Use an approved JavaScript-enabled browser. Open `START.html` for Dutch or `START-AR.html` for the optional Arabic guide. Keep the files together. If a browser disallows direct local files, respect that policy. The links were also checked as direct files with Firefox and WebKit.
2. Open the conversation. Pick the headphones. Compare the two lavender offers to the Netherlands. Select the second seller, then explicitly share the choice. Open the item and check the same seller, pack and €72.95. The other test shop asks €69.95. Neither button pays or reserves anything. The four examples are a local demonstration with form controls.
3. Switch delivery to Belgium and language to French. Try a bottle with a €25 budget. Check that the €19.95 item with €4.95 delivery is affordable. Lower the maximum to €24.89. The €24.90 offer should disappear. The maximum is inclusive. For a strict “under €25” question, enter €24.99.
4. Try the table example in the buyer guide. The accompanying plates show a total for two one-pack purchases. Switch the table seller and check the seller count, shipping and combined total. The public reference to a single offer can be pasted back into Kompas or the shop search bar. A changed price needs a fresh review.
5. The readiness report is internal. It explains why these examples cannot be submitted. No public page, advertising account, search index or model is updated by opening any of these files.

## Optional local software

Use only test data, a current Node 24 runtime and an isolated local profile. No sign-in, AI service or personal details are needed for the previous section. The following modules are independent.

* `BORVAT-Shopping.zip` contains a [skill and local MCP server](../../../integrations/borvat-shopping/README.md). A compatible host can import the folder. For a stdio client, use `node` with the absolute path to the unpacked `borvat-shopping/server.mjs`. Start with the embedded catalogue. A compatible card host can request `show_borvat_selection` after reading public offers. Other clients can use the text and code. Check the host's data handling before sharing anything with it. Use a test host only.
* `BORVAT-Kompas.mcpb` is a [separate unsigned desktop test](../../../integrations/borvat-shopping/desktop/README.md). It uses the embedded catalogue. Do not override trust or installation restrictions. Validation used the reference CLI and local test clients. No desktop account was connected.
* `BORVAT-Login.zip` contains `borvat-login/START.txt`. From that directory run `node start.mjs`, then open a listed URL at `127.0.0.1:4196`. The second local process endpoint uses port 4197. Try refusal, an ordinary test choice, explicit linking and unlinking. There are no real credential fields or providers. Close with Ctrl+C.
* `BORVAT-Team-Lab.zip` contains [the connected test store](../2026-12-15-receipts/RUNBOOK.md). From its `BORVAT` folder use `node start.mjs` for the two active test shops, or `node start-merchants.mjs` for the six-shop exercise. Use only one at a time. An optional local plugin process can read the team's grouped public catalogue with `--team`. The explicit local HTTP mode uses `--http` and `http://127.0.0.1:4193/mcp`. Neither flag is in the default plugin configuration. Do not expose loopback listeners to the Internet.

## Build from the repository root

Use a clean detached review checkout, the frozen marketplace lock and the [existing preparation instructions](../../../README.md). Keep all .env files, private user data and real services absent. Use the reviewed commands only. Some older application scripts operate against live services. Use Node 24, Python 3 and the repository's existing Bun environment. Provide Playwright Core as an absolute `PLAYWRIGHT_MODULE` path ending in `index.mjs`, `AXE_MODULE` as the absolute `axe.min.js` path and `CHROMIUM_PATH` as the browser executable. Use matching local browser binaries and native libraries. The [command inventory](evidence/commands.json) identifies the measured versions.

Reserve loopback ports 4175, 4176, 4193, 4196 and 4197 for these tests. Run packaging and connected tests sequentially. The packaging command builds the private shop, checks the extracted application and plugin, builds the conversation, desktop, merchant, support and identity modules and assembles the guide.

```sh
OUT="$(mktemp -d)"
chmod 700 "$OUT"
npm run commerce:package:review
DIST=apps/marketplace/dist
unzip -q "$DIST/BORVAT-Review-V3.1.zip" -d "$OUT"
KIT="$OUT/BORVAT-Review-V3.1"
(cd "$KIT" && sha256sum --strict -c SHA256SUMS)
npm run commerce:test:review -- "$KIT"
npm run commerce:test:kompas
npm run commerce:test:shopping
npm run commerce:test:kompas-browser
npm run commerce:test:chat
npm run commerce:test:login
npm run commerce:test:login-browser
npm run commerce:test:visibility
npm run commerce:test:visibility-browser
npm run commerce:test:catalog-format
npm run commerce:test:search-pages
npm run commerce:test:search-browser
npm run commerce:test:invoice-pages
npm run commerce:test:invoice-volume
```

For direct-file coverage set `BORVAT_TEST_BROWSER` to `firefox` or `webkit`. Add `-- --files` to the chat and Kompas browser commands. The review test uses direct files for these engines automatically. Set `BORVAT_TEST_EXECUTABLE` only when using a matched non-default binary. The Chromium paths use locally intercepted bytes. The browser's optional tool interface is exercised by `npm run commerce:test:site-tools` with a supporting Chromium test build. Do not change any user's browser configuration.

For the opt-in card integration use a separate, inspected test installation of `@modelcontextprotocol/client` 2.5.0 and `@modelcontextprotocol/ext-apps` 2.0.4. Set `BORVAT_MCP_TEST_MODULES` to the absolute directory containing the `@modelcontextprotocol` folder. This is outside the product's dependencies. Then run the following in sequence with the above environment.

```sh
npm run commerce:test:shopping-cards
BROWSER_EVIDENCE_DIR="$OUT/price" npm run commerce:test:lab-shopping
BROWSER_EVIDENCE_DIR="$OUT/connected" npm run commerce:test:connected
```

The UCP schema check is offline. Supply a local tree of the [72 pinned public schema documents](../../../integrations/borvat-shopping/catalog/2026-08-25.json) at their relative paths for the 2026-08-25 release. With `jsonschema` 4.26.0 and `referencing` 0.37.0, use `npm run commerce:check:catalog-format -- "$SCHEMA_TREE"`. This validates generated test messages without publishing a profile. No documents are fetched automatically.

The [warehouse comparison](NATIVE.md) needs the existing disposable native environment, sufficient shared memory and private unused ports. Do not run that work against an existing tenant or at the same time as the other browser exercises.

## Integrity and rollback

The delivered kit uses the `e67f56a` production-disabled build for the store and assistants. At `da3aeeb` the six merchant and support files were rebuilt and the guide reassembled. These files fix a first-paint language race in the prior trial. The in-memory search checks at `e3d1605` add no public distribution. A new build can differ because of generated runtime content. Verify its own member digests and repeat the behavioural checks. The archived bytes can be checked against this review with `python3 -B docs/commerce-integration/2026-12-15-shopping/verify.py /path/to/BORVAT-Review-V3.1.zip`. Digest equality is an integrity check, no publisher signature.

A [second clean build](evidence/rebuild.json) at `e3d1605` used the single packaging command. Nineteen top-level payloads matched exactly. Only the Team Lab archive and the corresponding checksum list differed. Inside the lab 422 of 426 files matched exactly. Four generated modules differed by two generated name pairs, the local name of the same lazy SSR handler, and order and modification times in the 169-entry Nitro asset map. The supplied kit remains the one checked in the native run. To compare two **trusted local** builds, use the commands below. The helper is specific to this build layout and is separate from the exact digest check.

```sh
CHECKS=docs/commerce-integration/2026-12-15-shopping
python3 -B "$CHECKS/test_compare.py"
python3 -B "$CHECKS/compare-builds.py" "$REVIEW_ZIP" "$DIST/BORVAT-Review-V3.1.zip"
```

Disconnect any test plugin, close local processes, and discard only the private profile, generated test state and extracted copies created for this review. To reproduce the earlier behaviour, use a separate detached checkout at `4114646c41de55cb87f2d8ab13196791638822b5` with fresh test data and the earlier matching server and client. Never overwrite another checkout, migrate a real database, rewrite shared history or mix a new client with an older server.
