# BORVAT Global Marketplace

**Four-market review · 21 December 2026** · [التقرير بالعربية](docs/commerce-integration/2026-12-20-seller-journeys/REPORT.md) · [دليل الهاتف PDF](docs/commerce-integration/2026-12-20-seller-journeys/BORVAT-AR.pdf) · [Screenshots](docs/commerce-integration/2026-12-20-seller-journeys/GALLERY.md) · [Rebuild and replay](docs/commerce-integration/2026-12-20-seller-journeys/REPLAY.md)

Extract the private `BORVAT-Review-V4.zip`. Open `START.html` for Dutch or `START-AR.html` for Arabic. [Compare offers](docs/commerce-integration/2026-12-20-seller-journeys/BUYERS.md) for one pack, then check whether the same seller and delivered price survive a change of language. In the [seller centre](docs/commerce-integration/2026-12-20-seller-journeys/SELLERS.md), group three orders into one picking list and follow the effect of an earlier return on [the next Wednesday](docs/commerce-integration/2026-12-20-seller-journeys/RECEIPTS.md). The [warehouse comparison](docs/commerce-integration/2026-12-20-seller-journeys/INVENTORY.md) keeps the original control and diagnostic trials separate.

To inspect the local evidence without installing the application, run `python3 -B docs/commerce-integration/2026-12-20-seller-journeys/verify.py`. To check the exact distributed archive, add its path as the only argument. The [branch comparison](docs/commerce-integration/2026-12-20-seller-journeys/BASE.md) covers the earlier drafts, known missing media and outstanding source checks.

The [earlier shopper review](docs/commerce-integration/2026-12-15-shopping/REPORT.md), [V3.1 replay](docs/commerce-integration/2026-12-15-shopping/REPLAY.md) and [assistant tools](integrations/borvat-shopping/README.md) remain available. Identity, public search and granting an assistant access are independent choices. No provider, channel, public crawler or real purchase has been activated.

The review branch continues the existing TanStack Start marketplace and keeps production checkout closed. The Netherlands and Belgium use Dutch as the initial language, Germany uses German and France uses French. Belgium also has explicit French selection. English and Arabic are optional languages. All shopping examples are in EUR. The [invoice register](docs/commerce-integration/2026-12-15-shopping/REGISTER.md) and [warehouse measurements](docs/commerce-integration/2026-12-15-shopping/NATIVE.md) extend the [service and receipt review](docs/commerce-integration/2026-12-15-receipts/REPORT.md).

Follow [a private question](docs/commerce-integration/2026-12-15-receipts/SUPPORT.md) from buyer to BORVAT, switch roles and check what a consulted shop actually sees. Review a separate merchant question with a GTIN. The portable files replay fictional examples. For independent sessions, protected contact fields and live replies on loopback use the connected team lab. Keep all data synthetic.

Try [Why this Wednesday?](docs/commerce-integration/2026-12-15-receipts/RUNBOOK.md) in the stand-alone files, or run `node start-merchants.mjs --receipt-review` inside the extracted team lab for a signed synthetic correction with separate reviewers. See the [innovation register](docs/engineering/INNOVATION.md), [buyer protections](docs/commerce-integration/2026-12-15-receipts/BUYER.md), [native evidence](docs/commerce-integration/2026-12-15-receipts/NATIVE.md) and [earlier pilot](docs/commerce-integration/2026-12-14-merchants/REPORT.md).

| Review path | Build and use |
| --- | --- |
| [Four-market buyer and merchant examples](docs/commerce-integration/2026-12-20-seller-journeys/REPLAY.md) | `npm run commerce:package:journeys` builds `BORVAT-Review-V4.zip`. Run the package steps sequentially. |
| [Estimate the cost of delegated issuance](docs/commerce-integration/2026-12-15-receipts/INVOICES.md) | Open **Facturen** in the merchant profile for a weekly preview and per-original CSV. For a separate local pricing worksheet use the [build and test guide](docs/commerce-integration/2026-12-15-receipts/RUNBOOK.md#review-an-invoice-week). No deduction or real issue. |
| Conversations and contact privacy | `npm run commerce:build:conversations` produces `BORVAT-Conversations.html` and `BORVAT-Conversations-AR.html` |
| Receipt, late report and the effect on two Wednesdays | `npm run commerce:build:receipts` produces `BORVAT-Receipts.html` and the optional `BORVAT-Receipts-AR.html` |
| Receipt weeks and return holds | `npm run commerce:build:merchants` produces `BORVAT-Merchants.html` and the Arabic entry `BORVAT-Merchants-AR.html` |
| Compare total price, arrival and shop count | `npm run commerce:build:basket` produces `BORVAT-Basket.html` with three products and a separate test cart |
| Portable shop | `npm run commerce:build:portable` produces a self-contained `BORVAT-Demo.html` |
| Isolated storefront | `npm run commerce:build:isolated` followed by `npm run commerce:package:local` produces `BORVAT-Local-Shop.zip` |
| Separate buyer, staff and shop profiles | `npm run commerce:build:connected-test` followed by `npm run commerce:package:lab` produces `BORVAT-Team-Lab.zip` |

See the [seller walkthrough](docs/commerce-integration/2026-12-14-merchants/RUNBOOK.md) before starting. Inside the extracted team archive, run `node start-merchants.mjs` for six synthetic shops. The ordinary `node start.mjs` still uses two active shops. Outputs go to `apps/marketplace/dist`. Use only fictional details. The packages are for local review. The team lab uses test doubles. A separate [native exercise and open findings](docs/commerce-integration/2026-12-14-merchants/NATIVE.md) uses pinned warehouse and accounting checkouts with fresh ERPNext sites. Payment remains simulated throughout.

**A seller earns on customer handover.** Each parcel belongs to the Monday–Sunday week when the buyer takes possession. Its original payout date is the second Wednesday after that Sunday. See the [rules and seven sample statements](docs/commerce-integration/2026-12-14-merchants/SETTLEMENT.md) and [seller screen](docs/commerce-integration/2026-12-14-merchants/evidence/screens/nl-NL-desk.jpg). Run `python3 -B docs/commerce-integration/2026-12-14-merchants/verify.py` to check this evidence offline. Add a directory argument to verify the six distributed files against the recorded builds.

Review the [acceptance mapping](docs/commerce-integration/2026-12-14-continuation/ACCEPTANCE.md), [development plan](docs/commerce-integration/DELIVERY-PLAN.md) and [source change register](docs/commerce-integration/source-changes.json). The [October integration report](docs/commerce-integration/REPORT.md) and foundation reports retain their original test identities.

Start with the [Brussels scene](docs/commerce-integration/2026-12-14-continuation/evidence/screens/studio-be.jpg) and [delivered-price comparison](docs/commerce-integration/2026-12-14-continuation/evidence/screens/compare.jpg). The [operator guide](docs/commerce-integration/2026-12-14-continuation/RUNBOOK.md) covers seller approval, changing delivery terms, parcels, product recalls, withdrawals, interrupted payments and daily reconciliation. The [previous checkpoint](docs/commerce-integration/2026-12-14/REPORT.md) remains available. To check that earlier archive offline, run `python3 docs/commerce-integration/2026-12-14-continuation/verify.py`. Optionally append a directory containing the three original distributions to verify those bytes too.

The owner adopted the [unified engineering mandate V1.1](docs/engineering/BORVAT-Mandate-V1.1-AR.txt) on 15 December 2026. See [the activation record](AGENTS.md#active-owner-mandate-v11--2026-12-15) for scope and retained controls. Work continues on the existing application with its source history and WMS/Accounting boundaries intact.

## Application and verification

Use Node 24 and Bun 1.3.13. Install `apps/marketplace` using `bun install --frozen-lockfile --ignore-scripts`. Its original Bun lock and dependency declarations are retained; do not silently adopt the archived stale/regenerated npm locks.

- `npm run commerce:build:isolated`: full original TanStack Start/Vite/Nitro application, explicit isolated mode, disposable Node server profile, no credential files or outbound network.
- `npm run commerce:build:default`: same application with isolated mode off, Node verification target. This is a build profile check, not a release.
- `npm run commerce:test:unit`: isolated route/dispatch, real router URL-boundary and buyer-reader regressions.
- `npm run commerce:test:browser`: original built app SSR and real browser journey. Requires `PLAYWRIGHT_MODULE`, `CHROMIUM_PATH`, `BROWSER_EVIDENCE_DIR`; optional browser library/font paths are documented in the report. The harness starts and stops its own loopback server.
- `npm run commerce:source-review`: verifies every recovered original text against either its immutable recovery hash or an explicitly recorded changed hash.
- `npm run foundation:check` and `npm run test:foundation`: historical reference/policy checks. They do not approve a release.

The 14 December [bounded source review](docs/commerce-integration/2026-12-14-merchants/evidence/logs/evolution.txt) and [full-tree lint comparison](docs/commerce-integration/2026-12-14-merchants/evidence/lint.json) retain the earlier results separately. The later checks on `26ba853` reported no lint errors or warnings. See the [source observations](docs/commerce-integration/2026-12-20-seller-journeys/BASE.md). The original `source:check` compares against exact recovery hashes. It still reports differences from intentional source changes. `source:require-complete` additionally fails on the 69 missing originals. A successful full app build does not satisfy asset parity. No replacement image is represented as an original.

The default application retains its original backend/authentication flows and disabled checkout. The isolated build uses synthetic products and browser-local test storage. It creates no real orders, stock movements, payments, invoices or financial entries. Do not point legacy migration/test scripts at a hosted database.

## Repository map

| Path | Purpose |
|---|---|
| `apps/seller-center` | [Standalone merchant workbench](apps/seller-center/README.md) with local test shops |
| `apps/marketplace` | Recovered original BORVAT application plus bounded reviewed implementation |
| `scripts/commerce-integration` | Full-app build, HTTP/browser and source-evolution verification |
| `docs/commerce-integration` | Current mandate, delivery plan, acceptance limits and evidence |
| `experiments/commercial-application` | Earlier standalone commercial preview and retained regression tests |
| `experiments/core-engine-v1`, `experiments/product-completion` | Preserved prototypes; not production APIs |
| `docs/mission03`, `docs/architecture` | Requirements, original acceptance specifications and architectural contracts |
| `docs/source-recovery`, `docs/execution` | Immutable recovery provenance and retained release/financial foundation gates |

Final financial-engine adoption, complete native acceptance, original media, actual provider contracts, security/professional review and operational launch remain open. No main merge, deployment, paid service or live financial activation is performed by this milestone.
