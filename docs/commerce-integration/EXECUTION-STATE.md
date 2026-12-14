# BORVAT execution state

## 14 December 2026 · seller proceeds and the six-shop pilot

Start with the [receipt-week implementation at `2c70e61`](2026-12-14-merchants/REPORT.md), [review steps](2026-12-14-merchants/RUNBOOK.md) and [four tasks for participants](2026-12-14-merchants/PILOT.md). A customer's handover or collection sets each parcel's payment week. The forecast keeps a return reserve within the same shop and company. The trial has simulated transfers, local carrier events and separate issuer routes. The [accounting exercise and warehouse timing findings](2026-12-14-merchants/NATIVE.md) and [formal acceptance gaps](2026-12-14-continuation/ACCEPTANCE.md) remain part of the release review. The branch stays in draft. The managed event below records the tested source and next actions.

## Earlier on 14 December 2026 · four-market continuation

Use the [review at `f6655c2`](2026-12-14-continuation/REPORT.md) and [open acceptance cases](2026-12-14-continuation/ACCEPTANCE.md). The draft is on `feature/borvat-signature`. Disposable exercises cover independent shops, stock movements, returns, invoice and payment recovery. Test payments and carrier events remain simulated. The release decision is open. The dated hosting notes that follow describe earlier work only.

## Historical state on 24 October 2026

**Full project OPEN.** Continue existing code; do not treat native HTTP tests as full rendered acceptance.

### Hosted preparation and concurrent source assembly

Read [HOSTED-CONTINUATION.md](2026-10-24/HOSTED-CONTINUATION.md) before relying on
the historical checkpoints below. Existing public preview remains isolated at
b771e309; no new connected deployment. This continuation adds actual-mount and
private-config checks plus explicit hosted synthetic transport (28server/journal
cases PASS;27frontend/typecheck PASS; both builds PASS). Accounting PR39/40 appeared
during execution: combined non-destructively in Draft PR42 at41bcac76. PR41 was
closed as superseded. Full cross-app acceptance remains BLOCKED/unperformed;
shared app admission and native invoice/payment hook routing still conflict.
The costed proposal is HOSTED-INFRASTRUCTURE.json ($52.75/month incremental,
not provisioned). SAM/production resources untouched. No old native result certifies
these new sources, and no continuing background task is implied.

- Branch `implementation/server-orders-2026-10-24`, Draft [PR34](https://github.com/borvat/borvat-global-marketplace/pull/34), stacked on PR33. No main merge or history rewrite.
- Last frozen native/compiled baseline `31e2db7c692dc0313c1cca7cebee17bbb6e2f923`:11 BORVAT native cases and3 compiled TanStack/Nitro HTTP cases PASS; upstream native55 PASS / browser1 BLOCKED. Source-qualified IDs and JSON are in [native acceptance](2026-10-24/NATIVE-ACCEPTANCE.md), [run06](2026-10-24/server-native/run06/MANIFEST.json).
- Render existing paid test service `srv-dbdr7rl9fdbs738d1ekg`:b771e309 LIVE in deploy `dep-dbe427ss728c7393fhl0`, existing0.5c-512mb, auto-deploy OFF. Public profile remains isolated; durable backend/native engines are not hosted there. Do not use ephemeral storage for durable orders.
- Frontend continuation `f98fa386529694ca721211bce389f050e642adfc`: lost-ACK/reload/body-change retries preserve checkout identity; expired quote requires explicit reconfirmation; malformed ACK never confirms or clears cart.27 frontend/typecheck and44 component/recovery PASS.17 SQLite service/loyalty and7 command journal PASS at the baseline. Connected and isolated builds plus isolated HTTP are separately recorded. Native/backend files unchanged from run06. Cancellation/native release/controlled manual expiry are verified in run06. No hosted expiry scheduler exists.
- Sources: WMS native proof pinned at `582469d37d4ff3f920e009bdd9cfe9ce5a5fe2f0`; newer PR30 `798e72f65b77a6a05edddf718923489662fb4779` inspected:13 dashboard/bootstrap/browser files changed, no native command contract diff. Its UI is not certified by this run; paired native Accounting `a2ba7f813561147ef6ea61c4cf3dc93e70ce0714`, exact16-file materialization (manifest retained). Separate Accounting invoice workbench PR38 was inspected, not merged or certified by this bridge. SAM remains scoped facts/proposals, no stock/financial writer.
- New test runtime is independently provisioned from hash-verified official Frappe/ERPNext16.52.0 and MariaDB11.8.9 archives with fresh sites/databases/keys. No production/SAM/WMS cloud DB or existing secrets reused. Keep tests explicitly synthetic and stop/delete their owned runtime after each run.
- Real blockers: no hosted durable order/native test environment; no configured approved PSP/carrier sandbox; local Chromium IPC denied and cloud viewport emulation unavailable (390/320 NOT_RUN); original69 binaries listed by Lovable but lossless export requires authorized access (preview401/editor access wall, connector binary-as-text is lossy).
- Open implementation: shared deployed loyalty service/consumer identity/rules/native discounted redemption; Marketplace partial shipment orchestration, commercial company/SKU/pack/tax/shipping/fee mapping; onboarding beyond preconfigured test companies; full admin/catalog/content/reports; complete EN/AR/RTL/device/accessibility acceptance. Do not relabel these as external blockers or completed features.
- Actual desktop1363px at f98: EN product→basket→invalid-fields→synthetic checkout→TEST-HR3BHPF5→reload→AR RTL; keyboard search ArrowDown/Enter→product. Two screenshot bytes saved with hashes in client-f98. No horizontal overflow on observed Arabic confirmation. Full network audit and mobile/connected operational rendering remain NOT_RUN.
- Rollback: retain2d2c221/95603f5/6f6b4ed on the same isolated preview. No production/main/provider/customer-mail actions authorized. No background development after session end is implied.

## Final incremental checkpoint — b771e309

Application source `b771e309191b9616007b6d83969202ff77629feb` adds only buyer catalogue
error-state/search/accessibility copy and its regression test after the f98 baseline.
Observed local results before execution-host loss: TypeScript/frontend27 PASS;
component/client-recovery45 PASS; isolated build and HTTP200/email405 PASS; edited lint
0 errors. The catalogue failure injector on the actual f98 desktop had recovered via Retry
but incorrectly continued announcing loading; b771 corrects that. Its rendered post-deploy
retest is **NOT_RUN** because the execution environment and browser became unavailable.
The two retained desktop screenshots are explicitly f98, not b771. Native/backend files
remain unchanged from the31e2db7/run06 proof.

Additional local CI equivalents observed at f98: foundation9PASS, core-money10PASS,
prototype124PASS. Original-parity completeness remains FAIL:69missing binaries plus
13bounded source evolutions, separately reviewed. These are not a green hosted CI result.
GitHub run [40066144087](https://github.com/borvat/borvat-global-marketplace/actions/runs/40066144087)
on b771 concluded failure with all four jobs NOT_STARTED due to an external account/runner
restriction, verified in the authenticated run UI. No steps or downloadable job logs exist.
No account/payment settings were changed, retries purchased or completeness gate weakened.

The final host disconnection happened before raw b771 logs and this supplemental local
CI output could be archived. Counts above are session observations, not invented log files.
Earlier run04/run05/run06/client-f98 artifacts and exact raw hashes are committed and
verified (13/4/4/12files respectively, zero hash mismatches). Code and tests are recoverable
from this branch; no uncommitted implementation is required to reproduce them.

Render attempt `dep-dbe427ss728c7393fhl0` targets b771 on the SAME isolated service/plan,
auto-deploy OFF. Deployment status is recorded separately after querying Render; never
infer native backend hosting from a successful frontend deploy. Full project remains OPEN.

Final Render query: **LIVE**, source `b771e309191b9616007b6d83969202ff77629feb`, deploy
`dep-dbe427ss728c7393fhl0`, finished `2026-10-24T05:25:55.049944Z`. Rendered retest remains NOT_RUN.

<!-- project-memory-state-v1 -->
```json
{
  "event": {
    "blockers": [
      "Default checkout and C1 remain on hold. The formal A01\u2013A35 cases have no release certification. Original text parity differs and 69 original assets remain missing.",
      "The hosted workflow did not execute its four jobs. Source-qualified local evidence stays separate.",
      "The warehouse browser portion of the combined lab remains unresolved. The pinned lab marks operating-system identity isolation blocked and the phase incomplete. Timing evidence cannot identify a particular database transaction or certify performance.",
      "All merchants, carrier events, fees and payment transfers in this trial are fictional. Production seller verification, accounting authority, provider sandbox and release-stack review remain open."
    ],
    "deployment": {
      "status": "unverified"
    },
    "evidence": [
      "docs/commerce-integration/2026-12-14-merchants/REPORT.md",
      "docs/commerce-integration/2026-12-14-merchants/SETTLEMENT.md",
      "docs/commerce-integration/2026-12-14-merchants/NATIVE.md",
      "docs/commerce-integration/2026-12-14-merchants/PILOT.md",
      "docs/commerce-integration/2026-12-14-merchants/RUNBOOK.md",
      "docs/commerce-integration/2026-12-14-merchants/SHA256SUMS",
      "docs/commerce-integration/2026-12-14-merchants/evidence/source.json",
      "docs/commerce-integration/2026-12-14-merchants/evidence/commands.json",
      "docs/commerce-integration/2026-12-14-merchants/evidence/attempts.json",
      "docs/commerce-integration/2026-12-14-merchants/evidence/packages.json",
      "docs/commerce-integration/2026-12-14-merchants/evidence/hosted.json",
      "docs/commerce-integration/2026-12-14-merchants/verify.py"
    ],
    "id": "borvat-receipt-week-pilot-20261214",
    "next_steps": [
      "Run the four merchant tasks in six fresh sessions, record unaided outcomes and repeat the first recurring difficulty.",
      "Agree bank cutoffs and holidays, issuer mandates, partial-return rules, commission taxes and shortfall handling with finance, legal and the regulated payment provider.",
      "Measure warehouse snapshot work against order count and test simultaneous reads and mutations on a separately qualified stack. Reconcile observed database diagnostic windows.",
      "Verify carrier proof for receipt, pickup and returns. Keep report and occurrence times separate. Reconcile the projection with provider and accounting statements before enabling any transfer.",
      "Preserve the formal decision gates. Complete original media recovery, obtain independent evidence on the intended release stack and resume hosted checks when available."
    ],
    "recorded_at": "2026-12-14T22:14:34Z",
    "schema_version": 1,
    "source": {
      "content_sha256": "52e08e43c59a6b917bdca29367a347ea6c499467bd6d9815da810e97f4d05405",
      "head": "ea9d349a7b8c9127cfbc3a7ad0726c5766e7abc9"
    },
    "status": "partial",
    "summary": "The executable six-shop pilot at 2c70e61 assigns each parcel to the week the customer receives it. The second Wednesday follows that Sunday. Older return tickets immediately reserve proceeds for that same shop and company. The local exercise includes delayed carrier reports, collection, a 20-day release, separate issuer routes, picking, spreadsheet pricing and reversible buyer basket comparisons in four European markets. The two-site merchant scenario reconciled 12 balanced test vouchers in ERPNext. The warehouse browser portion of the combined lab remains unresolved. The tested revision precedes this evidence and documentation. No live transfer, legal invoice, release or deployment was performed.",
    "tests": [
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-merchants/evidence/commands.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/lint.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/snapshot-check.json"
        ],
        "name": "Service and marketplace tests, type checks, native adapter tests and isolated lint",
        "scope": "historical",
        "source": {
          "content_sha256": "d177a8c47d9f8a4f710785363ad57b9308e2c933083da72fc9e2d39ec988bdd6",
          "head": "2c70e6186761d7ae4394c29da5dd2372685c5152"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-merchants/evidence/settlement.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/combinations.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/commands.json"
        ],
        "name": "Receipt weeks, 20-day calendar, 5,000 statements and basket choices",
        "scope": "historical",
        "source": {
          "content_sha256": "d177a8c47d9f8a4f710785363ad57b9308e2c933083da72fc9e2d39ec988bdd6",
          "head": "2c70e6186761d7ae4394c29da5dd2372685c5152"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-merchants/evidence/coverage.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/browser-retries.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/merchants.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/lab.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/connected.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/layout.json"
        ],
        "name": "Rendered merchant desk, buyer lab, connected checks and mobile layout",
        "scope": "historical",
        "source": {
          "content_sha256": "d177a8c47d9f8a4f710785363ad57b9308e2c933083da72fc9e2d39ec988bdd6",
          "head": "2c70e6186761d7ae4394c29da5dd2372685c5152"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-merchants/evidence/packages.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/review-kit.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/merchants-chromium.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/merchants-firefox.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/merchants-webkit.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/device-clock.json"
        ],
        "name": "Offline packs and three browser engines at the recorded HTML digests",
        "scope": "historical",
        "source": {
          "content_sha256": "d177a8c47d9f8a4f710785363ad57b9308e2c933083da72fc9e2d39ec988bdd6",
          "head": "2c70e6186761d7ae4394c29da5dd2372685c5152"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-merchants/CASHFLOW.md",
          "docs/commerce-integration/2026-12-14-merchants/evidence/wednesdays.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/wednesdays-chromium.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/wednesdays-firefox.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/wednesdays-webkit.json"
        ],
        "name": "Four Wednesdays, two companies and cash already paid in 992 combinations per engine",
        "scope": "historical",
        "source": {
          "content_sha256": "d177a8c47d9f8a4f710785363ad57b9308e2c933083da72fc9e2d39ec988bdd6",
          "head": "2c70e6186761d7ae4394c29da5dd2372685c5152"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-merchants/evidence/six-chromium.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/six-firefox.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/six-webkit.json"
        ],
        "name": "Six concurrent seller profiles, independent price review and buyer price selection across three engines",
        "scope": "historical",
        "source": {
          "content_sha256": "d177a8c47d9f8a4f710785363ad57b9308e2c933083da72fc9e2d39ec988bdd6",
          "head": "2c70e6186761d7ae4394c29da5dd2372685c5152"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-merchants/evidence/native-cycle.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/native-compiled.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/native.json"
        ],
        "name": "Native BORVAT service, compiled HTTP, mobile flow and direct two-company merchant reconciliation",
        "scope": "historical",
        "source": {
          "content_sha256": "d177a8c47d9f8a4f710785363ad57b9308e2c933083da72fc9e2d39ec988bdd6",
          "head": "2c70e6186761d7ae4394c29da5dd2372685c5152"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-merchants/NATIVE.md",
          "docs/commerce-integration/2026-12-14-merchants/evidence/native.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/attempts.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/timing.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/comparison.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/control.json"
        ],
        "name": "Combined bootstrap including the upstream warehouse browser",
        "scope": "historical",
        "source": {
          "content_sha256": "d177a8c47d9f8a4f710785363ad57b9308e2c933083da72fc9e2d39ec988bdd6",
          "head": "2c70e6186761d7ae4394c29da5dd2372685c5152"
        },
        "status": "blocked"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-merchants/evidence/hosted.json"
        ],
        "name": "Hosted preparation workflow on the executable snapshot",
        "scope": "historical",
        "source": {
          "content_sha256": "d177a8c47d9f8a4f710785363ad57b9308e2c933083da72fc9e2d39ec988bdd6",
          "head": "2c70e6186761d7ae4394c29da5dd2372685c5152"
        },
        "status": "blocked"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-merchants/evidence/gate.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/evolution.json",
          "docs/commerce-integration/2026-12-14-merchants/evidence/commands.json"
        ],
        "name": "Default hold, source evolution and unresolved source completeness",
        "scope": "historical",
        "source": {
          "content_sha256": "d177a8c47d9f8a4f710785363ad57b9308e2c933083da72fc9e2d39ec988bdd6",
          "head": "2c70e6186761d7ae4394c29da5dd2372685c5152"
        },
        "status": "blocked"
      }
    ]
  },
  "event_digest": "66b9e0e8232dde89f60fc15a87d6b6407a9b537327fe62eb226d84de993c151e",
  "schema_version": 1
}
```
<!-- /project-memory-state -->
