# Local checks for the marketplace components

From the repository root, build the default stylesheet and run in a new local evidence directory.

```sh
NODE_OPTIONS="--import=file://$PWD/scripts/foundation/no-external-network.mjs" npm run --silent commerce:build:default
export PLAYWRIGHT_MODULE=/absolute/path/to/playwright-core/index.mjs
export AXE_MODULE=/absolute/path/to/axe-core/axe.min.js
export CHROMIUM_PATH=/absolute/path/to/chromium
export BROWSER_EVIDENCE_DIR="$(mktemp -d)"
node --import ./scripts/foundation/no-external-network.mjs scripts/commerce-integration/route-fixture/browser.mjs
```

Use the marketplace lockfile installation and a local FFmpeg with lavfi and libvpx. Set `BORVAT_TEST_BROWSER` to `firefox` or `webkit` for those Playwright engines. Use `PLAYWRIGHT_BROWSERS_PATH` or `BORVAT_TEST_EXECUTABLE` for local binaries. Use a fresh output directory per browser.

The test builds the actual React components in memory and loads the CSS and fonts from the application. Routing, signed-in accounts, media operations and database responses are synthetic. Database writes change arrays only. The build rejects the hosted client and server imports. Localhost is a test origin fulfilled by Playwright, with no server. Unknown requests fail the run. The video is a silent, six-second local test pattern. WebKit may use in-memory images of its own controls.

The test exercises the shopping cart, saved products, seller approvals, product and seller clips, the exact offer link and badge expiration. It delays reads across account changes and advances a test clock for stock refresh and link expiry. It records asset hashes, checks, screenshots and tagged axe findings. The checks include visible toast messages. They do not prove live RLS, routing, media processing, actual rights or accessibility for every user. Use the connected rehearsal for real route transitions. No real accounts, secrets or production configuration are required.

The fixture also renders the account, paged order history, protected outlet, photo viewer, registration and OAuth consent screens. It simulates an absent session, changed permission request and mismatched return address. It uses no OAuth client, approval or email provider. Gallery tests use the [catalogue photos and credits](../../../apps/marketplace/public/demo/ATTRIBUTION.md) for a sample table setting.

The seller work overview uses exact counts of order lines, stock and pending proposals. The status fixture runs the same transition and ownership checks as the server with an array-backed client. It cannot reach the server function, authentication service or mail adapter. It exercises an edit one microsecond after opening, a failed write, a lost reply after shipping, duplicate short order numbers and switching accounts while a read is pending. Local transition receipts establish neither customer possession nor entitlement to funds.
