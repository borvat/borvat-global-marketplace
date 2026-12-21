# BORVAT execution state

## 15 December 2026 · seller service and handover

Read the [V1.1 review](2026-12-15-receipts/REPORT.md) and [runbook](2026-12-15-receipts/RUNBOOK.md) for the private V2 exercise at `5d02d53`. [The pricing study](2026-12-15-receipts/INVOICES.md) uses each company's verified issue week, while the [settlement contract](2026-12-15-receipts/CONTRACT.md) uses each customer's actual receipt. Keep the [conversation boundaries](2026-12-15-receipts/SUPPORT.md) and the [warehouse controls and timeout](2026-12-15-receipts/NATIVE.md) visible. Use the managed checkpoint below for exact source identities and open gates.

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
      "Historical parity and recovery completeness are open on both drafts. There are 68 unavailable original images and one missing video. A local current-source review covers 499 paths.",
      "The original warehouse confirmation timed out. Native alternatives are diagnostic. OS identity isolation remains blocked.",
      "The release stage remains ineligible. Evidence and foundation decisions for deployment are outstanding. The mandate keeps production data, legal documents, fees, live settlement, main merge and deployment outside this review."
    ],
    "deployment": {
      "status": "unverified"
    },
    "evidence": [
      "docs/commerce-integration/2026-12-20-seller-journeys/REPORT.md",
      "docs/commerce-integration/2026-12-20-seller-journeys/REPLAY.md",
      "docs/commerce-integration/2026-12-20-seller-journeys/SELLERS.md",
      "docs/commerce-integration/2026-12-20-seller-journeys/BUYERS.md",
      "docs/commerce-integration/2026-12-20-seller-journeys/RECEIPTS.md",
      "docs/commerce-integration/2026-12-20-seller-journeys/INVENTORY.md",
      "docs/commerce-integration/2026-12-20-seller-journeys/BASE.md",
      "docs/commerce-integration/2026-12-20-seller-journeys/verify.py",
      "docs/commerce-integration/2026-12-20-seller-journeys/evidence/commands.json",
      "docs/commerce-integration/2026-12-20-seller-journeys/evidence/hosted.json",
      "docs/commerce-integration/2026-12-20-seller-journeys/evidence/browsers.json",
      "docs/commerce-integration/2026-12-20-seller-journeys/evidence/review.json"
    ],
    "id": "borvat-seller-journeys-and-receipt-review-20261221",
    "next_steps": [
      "Read the Arabic review, follow REPLAY.md in a fresh local fixture and compare the actual picking and support workload with the scripted observations before deciding a field trial.",
      "Keep the original B01 workload and deadline in the next investigation. Compare proposed native changes against an unchanged reader on fresh sites. Obtain distinct OS identity evidence before considering acceptance.",
      "Reconcile a provenance-bearing original export against the 69 unresolved names. Keep the approved source change record separate from the historical inventory.",
      "Review target service permissions, verified company membership, account privacy and applicable country rules under separate authority before considering real registrations, documents or settlement."
    ],
    "recorded_at": "2026-12-21T23:10:05Z",
    "schema_version": 1,
    "source": {
      "content_sha256": "8f843957a64a57d24b4553a7bd8689923e0bb7cd452613a2722d20ad04e65729",
      "head": "afdc904f1bf0cf6b0dcd4004f25ca0f429e45518"
    },
    "status": "partial",
    "summary": "Continued the four-market branch from draft 50 at a340188. Published isolated changes to draft 54 including seller work, buyer selection and referral, receipt-based Wednesdays, cross-week return holds and the optional weekly invoice estimate. Kept enrolment, native sites and shipping exercises synthetic. Corrected the ERPNext issue check and the extracted six-shop lab after reproducing failure at c3244b9. Rechecked V4 at 26ba853 in three engines. Recovered a4dbc7a from a local Git bundle over the prior base and repeated 424 service and 43 workbench tests. App checks and prototype regressions succeeded on that draft. Two original source checks still fail. The unmodified warehouse control timed out at B01 after 14 scenarios. The independent index and grouped profiles retain their own observations. Local checks do not authorize any public rollout.",
    "tests": [
      {
        "evidence": [
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/commands.json",
          "docs/commerce-integration/2026-12-20-seller-journeys/REPORT.md"
        ],
        "name": "restored-ready-uploaded-commerce-service \u00b7 node --import ./scripts/foundation/no-external-network.mjs --test --test-concurrency=2 tests/commerce-server/*.test.mjs",
        "scope": "historical",
        "source": {
          "content_sha256": "b06dd29e27883fac37a1e92a51b1a32525f53d951b06b7f2a4d8526eca83ca12",
          "head": "a4dbc7aa13b3d78b864d542663e4939b02213967"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/commands.json",
          "docs/commerce-integration/2026-12-20-seller-journeys/SELLERS.md"
        ],
        "name": "restored-ready-uploaded-seller-center \u00b7 node --import ./scripts/foundation/no-external-network.mjs --test apps/seller-center/tests/*.test.mjs",
        "scope": "historical",
        "source": {
          "content_sha256": "b06dd29e27883fac37a1e92a51b1a32525f53d951b06b7f2a4d8526eca83ca12",
          "head": "a4dbc7aa13b3d78b864d542663e4939b02213967"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/commands.json",
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/invoices.json"
        ],
        "name": "restored-issuer-volume \u00b7 TMPDIR=/dev/shm node --import ./scripts/foundation/no-external-network.mjs scripts/commerce-integration/invoice-pages-volume.mjs",
        "scope": "historical",
        "source": {
          "content_sha256": "b06dd29e27883fac37a1e92a51b1a32525f53d951b06b7f2a4d8526eca83ca12",
          "head": "a4dbc7aa13b3d78b864d542663e4939b02213967"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/commands.json",
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/review.json"
        ],
        "name": "ready-kit \u00b7 NODE_OPTIONS=\"--import=file://$PWD/scripts/foundation/no-external-network.mjs\" npm run --silent commerce:package:journeys",
        "scope": "historical",
        "source": {
          "content_sha256": "42d6a0a619c493044f2caee0ac4dd9fed849c533c8ba6ab5e583b0bd6ee282a7",
          "head": "26ba85357242b4f1811e4cb317a9e568cdc46130"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/commands.json",
          "docs/commerce-integration/2026-12-20-seller-journeys/BASE.md"
        ],
        "name": "ready-uploaded-base-parity \u00b7 npm run --silent source:check",
        "scope": "historical",
        "source": {
          "content_sha256": "42d6a0a619c493044f2caee0ac4dd9fed849c533c8ba6ab5e583b0bd6ee282a7",
          "head": "26ba85357242b4f1811e4cb317a9e568cdc46130"
        },
        "status": "fail"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/commands.json",
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/media.json"
        ],
        "name": "ready-uploaded-base-original \u00b7 npm run --silent source:require-complete",
        "scope": "historical",
        "source": {
          "content_sha256": "42d6a0a619c493044f2caee0ac4dd9fed849c533c8ba6ab5e583b0bd6ee282a7",
          "head": "26ba85357242b4f1811e4cb317a9e568cdc46130"
        },
        "status": "fail"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/commands.json",
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/native.json"
        ],
        "name": "erp-fixed-control \u00b7 python3 -B \"$WORK/native_comparison.py\" native-fixed-control control",
        "scope": "historical",
        "source": {
          "content_sha256": "5f9bf14cbb87b503628fba869a3e1e419e19068fc9f532204f64314df613ce3c",
          "head": "219470b448c6c3a2af402bac46d15f2903ffdd1b"
        },
        "status": "fail"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/commands.json",
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/native.json"
        ],
        "name": "erp-fixed-measured \u00b7 python3 -B \"$WORK/native_comparison.py\" native-fixed-measured measured",
        "scope": "historical",
        "source": {
          "content_sha256": "5f9bf14cbb87b503628fba869a3e1e419e19068fc9f532204f64314df613ce3c",
          "head": "219470b448c6c3a2af402bac46d15f2903ffdd1b"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/commands.json",
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/native.json"
        ],
        "name": "erp-fixed-grouped \u00b7 python3 -B \"$WORK/grouped_comparison.py\" native-fixed-grouped grouped",
        "scope": "historical",
        "source": {
          "content_sha256": "5f9bf14cbb87b503628fba869a3e1e419e19068fc9f532204f64314df613ce3c",
          "head": "219470b448c6c3a2af402bac46d15f2903ffdd1b"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-20-seller-journeys/evidence/commands.json",
          "docs/commerce-integration/2026-12-20-seller-journeys/BASE.md"
        ],
        "name": "posted-financial-figures \u00b7 NODE_OPTIONS=\"--import=file://$PWD/scripts/foundation/no-external-network.mjs\" npm run --silent test:core-money",
        "scope": "historical",
        "source": {
          "content_sha256": "b06dd29e27883fac37a1e92a51b1a32525f53d951b06b7f2a4d8526eca83ca12",
          "head": "a4dbc7aa13b3d78b864d542663e4939b02213967"
        },
        "status": "pass"
      }
    ]
  },
  "event_digest": "70a1d9ebd167669f2201482ccb4aa65c78b7b0f63cb01db92bfd2629cabff67d",
  "schema_version": 1
}
```
<!-- /project-memory-state -->
