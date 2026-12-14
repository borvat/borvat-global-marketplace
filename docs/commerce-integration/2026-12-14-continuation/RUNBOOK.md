# How to inspect the four-market build

Use the [source identity](evidence/source.json), [package digests](evidence/packages.json), [checks and timings](evidence/commands.json), [coverage](evidence/coverage.json) and [native run](evidence/native.json) together. Run from a private test computer with invented data. Keep the default checkout hold in place. The three distribution files belong to the same executable source, with different storage boundaries.

## Choose a review file

| File | Start | State and limitations |
| --- | --- | --- |
| `BORVAT-Demo.html` | Save locally and open in a browser that supports scripts in local files. | No installation. Embedded assets. The test shop can demonstrate a combined basket. Some mobile file viewers do not run JavaScript. Cart and test order continuity depend on browser storage and the file path. |
| `BORVAT-Local-Shop.zip` | Extract completely. In `BORVAT`, run `node start.mjs` with Node.js 24. Windows users can run `Start-Windows.cmd`. | Open the printed loopback address on port 4173. This is the local storefront with browser state. |
| `BORVAT-Team-Lab.zip` | Extract under Linux, macOS or WSL2. In `BORVAT`, use Node.js 24 and run `node start.mjs`. | Ports 4175 and 4176. Test buyers, sellers and reviewers each use their own browser profile. The local service and simulators run in temporary directories. Payments, warehouse and carrier are simulated in this package. |

For the browser versions choose Netherlands, Germany, Belgium or France in the header. Dutch and French share the Belgian destination. Changing language does not itself change the shipping country. For direct navigation use the query strings below. In the single file place the page path and its query after the hash, for example `BORVAT-Demo.html#/discover?country=BE&lang=fr&category=Tuin&price=delivered&max=30`.

| Destination | Homepage | Workbench |
| --- | --- | --- |
| Netherlands | `/` | `/workbench` |
| Germany | `/?country=DE` | `/workbench?country=DE` |
| Belgium in Dutch | `/?country=BE` | `/workbench?country=BE` |
| Belgium in French | `/?country=BE&lang=fr` | `/workbench?country=BE&lang=fr` |
| France | `/?country=FR` | `/workbench?country=FR` |

### Ten minutes as a buyer

1. Open BORVAT Studio in the campaign shelf. Switch between the four city scenes. Choose specific variants. Inspect the current totals and the effect on the existing basket before adding the selection. Try a new list instead.
2. In Belgium choose French. Set the garden category and €30 maximum. The smaller planter is €29.95. Include standard delivery. At the test rate of €4.95 the new total is €34.90. Clear just the maximum. Check the dated estimate, price breakdown and sort explanation. On a phone compare a pair, switch offers or sizes and hide identical characteristics.
3. Set a delivered budget and date in the gift finder. Choose an available match. Put it in a private list. Transfer a selection using the explicit export action, then preview it before importing. Check that the recipient can choose their own list name and budget. Recheck the seller, stock, destination and total. The file documents selections and can reveal shopping interests. Share it deliberately.
4. Add a bottle from test shop A and the €29.95 planter from B. Review the seller suggestion and the effect on shipping. Apply it explicitly, then undo it. Neither step places an order. A current quote can differ. A price change can lower the goods price while increasing delivery charges.
5. Use only the example checkout values. The team lab checks out one seller at a time. Follow the saved test order. The default application has no live checkout. Read a recall on an affected order and check that the other item can still be purchased. An unavailable cart line stays visible for manual removal without a false €0 price.

### Team exercises

Keep the terminal open. The team lab prints the temporary test roles locally. Use separate browser profiles for distinct participants. Opening another tab of the same profile shares the same session. Use the dedicated workbench for staff. Start one scenario at a time and stop it with Ctrl+C before changing fixtures. Normal shutdown removes temporary databases. Never publish the archive as a hosted service.

| Start command from the extracted BORVAT folder | Exercise | Evidence |
| --- | --- | --- |
| `node start.mjs` | Two active test sellers and an invited third shop. Review admission and offer separately. Try tariff approvals, the price sheet editor, a multi-parcel order, return, withdrawal, support and delivery-linked reviews. | [Team](evidence/lab.json) · [Price](evidence/prices.json) · [Private list transfer](evidence/transfer.json) |
| `node start.mjs --catalog` | Review a shared product and return a conflicting size before independent approval. | [Matching](evidence/matching.json) |
| `node start.mjs --recovery` | Look up pending command confirmations using the original identity. Do not issue a second movement. | [Recovery](evidence/recovery.json) |
| `node start.mjs --late-capture` | Review a simulated payment after cancellation and release. A second administrator approves the supported refund. | [Late notice](evidence/late.json) |
| `node start.mjs --shortfall` | Restore the test seller’s shortfall, one approved entry at a time. Check the final cent. | [Shortfall](evidence/shortfall.json) |
| `node start.mjs --day-check` | Reconcile provider and bank independently on the Amsterdam clock change. | [Daily review](evidence/day.json) |
| `node start.mjs --year-check` | Inspect the fictional quarterly totals, independent exclusions and a linked annual correction. No report is filed. | [Annual review](evidence/annual.json) |

## Engineering replay

1. Use a full clone of [the review branch](https://github.com/borvat/borvat-global-marketplace/tree/feature/borvat-signature). The historical emission check needs the recorded ancestor commits. Check out [the executable revision](https://github.com/borvat/borvat-global-marketplace/commit/f6655c2ba1a562e123725fe989a6098dc2b84d9d) in a fresh detached directory. Confirm that `git status --porcelain` prints nothing. No production configuration belongs here.
2. Record tool versions against [source.json](evidence/source.json). In `apps/marketplace` run `bun install --frozen-lockfile --ignore-scripts`. The JavaScript verification uses Node.js 24. Install the recorded Playwright and axe-core versions separately in a disposable tools directory. Provide the matching Chromium, Firefox and WebKit engines. WebKit was exercised under Linux.
3. [commands.json](evidence/commands.json) gives each exact command, working directory, timestamps, return code and two hashes. Replace `$REPO`, `$TOOLS`, `$WORK` and `{out}` with your own clean checkout, tools directory, scratch directory and empty evidence directory. Use an isolated machine with no production credentials. The allowed browser tests contact only their test servers. Use the order within each group.
4. Run the root, audit and lint groups. Inspect the three expected nonzero results independently. The original import hash comparison, completeness and C1 release status must stay visible. Run service and capacity checks without competing load. Next run the build group sequentially, including the connected lab checks before building the other runtime. Use the portable group after the team package exists. Each browser harness owns its local server. Rebuilding a served directory during a browser session invalidates the evidence.
5. Run the native rehearsal separately using the [pinned dependencies and launcher](https://github.com/borvat/borvat-global-marketplace/blob/f6655c2ba1a562e123725fe989a6098dc2b84d9d/docs/commerce-integration/2026-12-14/RUNBOOK.md#native-rehearsal) and an empty output directory. Use the current executable revision for the connected build. Verify the source commitments before and after, fresh sites, stock balances, vouchers and cleanup against [the current native ledger](NATIVE.md). No instructions in the older report constitute a runtime acceptance for this version.
6. Compare the resulting scoped outputs to the relevant receipt. Timestamps, test order numbers, durations and generated archive hashes can vary across runs. The archived command output SHA-256 is for the original local stream. The separate log SHA-256 covers the archived normalized file after normalizing local paths, terminal controls and trailing whitespace. Large build logs are compressed with gzip. The evidence bundle excludes raw native logs, sites, addresses and access material.

## Stop, rollback and retry

Stop the team or local service with Ctrl+C. Discard its temporary test data, remove exported test files and clear the isolated browser profile. For an interrupted order, reopen the same profile and inspect saved orders before any new attempt. If delivery, amount or eligibility changed, request a fresh quote and make a new decision. For unconfirmed stock, invoice or payment effects, use the matching read and escalation process. A missing answer does not justify a second dispatch.

The change is reviewable on one branch. There is no deployed release to revert. To abandon the exercise, keep the evidence, stop the isolated profiles, and branch again from the recorded integration base. Preserve published history and do not replay the historical fixture purges.
