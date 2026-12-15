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
      "Formal release and financial foundation decisions are missing. Strict source parity is incomplete with 69 unresolved assets. The earlier unindexed B01 control failed. OS identity isolation is blocked and the phase is incomplete.",
      "No eligible product was cleared for external publication. The local sign-in and marketplace examples contain synthetic data only. Remote account linking and live commerce remain closed.",
      "GitHub reported the account billing lock for all four jobs before execution on the recorded task commit. Local results do not replace hosted checks."
    ],
    "deployment": {
      "status": "unverified"
    },
    "evidence": [
      "docs/commerce-integration/2026-12-15-shopping/REPORT.md",
      "docs/commerce-integration/2026-12-15-shopping/REPLAY.md",
      "docs/commerce-integration/2026-12-15-shopping/ASSISTANTS.md",
      "docs/commerce-integration/2026-12-15-shopping/DISCOVERY.md",
      "docs/commerce-integration/2026-12-15-shopping/REGISTER.md",
      "docs/commerce-integration/2026-12-15-shopping/NATIVE.md",
      "docs/commerce-integration/2026-12-15-shopping/evidence/commands.json",
      "docs/commerce-integration/2026-12-15-shopping/evidence/review.json",
      "docs/commerce-integration/2026-12-15-shopping/evidence/buyer.json",
      "docs/commerce-integration/2026-12-15-shopping/evidence/discovery.json",
      "docs/commerce-integration/2026-12-15-shopping/evidence/native.json",
      "docs/commerce-integration/2026-12-15-shopping/evidence/hosted.json"
    ],
    "id": "borvat-shopping-assistant-review-20261215",
    "next_steps": [
      "Use REPLAY.md for the synthetic buyer and merchant review. Collect user comprehension, conversion and assistance costs only after participant approval. Keep the prior privacy and receipt studies in scope.",
      "Before public discovery verify seller authority, catalogue and delivery evidence, regulated content, GTINs and channel eligibility country by country. Each public feed, authentication provider or distribution request needs its own review.",
      "Keep the earlier original warehouse control. Evaluate multi-writer locking, invalidation and production-scale journals in an approved environment. Resolve the original source assets, foundation decision and independent OS identities before any release.",
      "Preserve the earlier tracking, question, refund hold and weekly issuance boundaries. Require separate authority before provider access, financial posting, outreach or deployment."
    ],
    "recorded_at": "2026-12-15T14:43:16Z",
    "schema_version": 1,
    "source": {
      "content_sha256": "a0b888f9d3ac6e0880297bb8fde4d823005ba0903826df1ade0de32f5d19b710",
      "head": "eac81ed35ec7b4303c9d1317b7a0f6ccc8d8dc2a"
    },
    "status": "partial",
    "summary": "V1.1 private shopping review on feature/borvat-signature, draft PR 39. The buyer can compare a pair and retain the precise shop, pack and delivered price through a local conversation, anonymous tool or browser. A separate two-origin sign-in rehearsal uses test identities. Initial connected product HTML and interactive offers agree. No feed, public URL, assistant registration, live auth or checkout. NL, BE in two languages, DE and FR remain primary. V3.1 independent rebuild compared. The register now pages 5,000 originals with a 113.55 EUR forecast. Issuance and customer possession have distinct weeks. The first final native trial timed out. A separate unchanged replay passed the diagnostic profile, then compared the 59 shipment reads to one grouped read without the trial index. The earlier unindexed browser control and OS separation remain blocked. No deployment, merge, invoice, charge or partner outreach.",
    "tests": [
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-shopping/evidence/commands.json"
        ],
        "name": "Isolated server suite with 308 checks on the recorded service source",
        "scope": "historical",
        "source": {
          "content_sha256": "a06b009de41ee19dd2d72e032ca84e526b6ebbc329bc691ef6ec9f3fbd0f1ec7",
          "head": "91c6f0d7f3ad2f336447a23edc1b0bda8eb17422"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-shopping/evidence/commands.json",
          "docs/commerce-integration/2026-12-15-shopping/evidence/rebuild.json",
          "docs/commerce-integration/2026-12-15-shopping/compare-builds.py"
        ],
        "name": "Fresh npm run commerce:package:review and separate generated asset comparison",
        "scope": "historical",
        "source": {
          "content_sha256": "a2a792609eaae22c734ce3aaba7439fb10e01b7dc0248a729b565dad4007321b",
          "head": "e3d160541b3b18eb6f2cf157d0673058a24cdcb2"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-shopping/evidence/commands.json",
          "docs/commerce-integration/2026-12-15-shopping/evidence/buyer.json"
        ],
        "name": "Public shopping plugin on the reference client with 680 exact links and anonymous reads",
        "scope": "historical",
        "source": {
          "content_sha256": "8bf6c335662c8a15cd74d4c0d69111f6601ee4eb27809268a1bf8593c67e3f11",
          "head": "e67f56abb33861bce27f4b54e9b7d419348f94e6"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-shopping/evidence/commands.json",
          "docs/commerce-integration/2026-12-15-shopping/evidence/discovery.json",
          "docs/commerce-integration/2026-12-15-shopping/evidence/regression.json"
        ],
        "name": "Extracted store, initial HTML and reviewed seller price change in commerce:test:lab-shopping",
        "scope": "historical",
        "source": {
          "content_sha256": "8bf6c335662c8a15cd74d4c0d69111f6601ee4eb27809268a1bf8593c67e3f11",
          "head": "e67f56abb33861bce27f4b54e9b7d419348f94e6"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-shopping/evidence/commands.json",
          "docs/commerce-integration/2026-12-15-shopping/evidence/buyer.json"
        ],
        "name": "Three browser engines, selection card, consent and local sign-in cases on the clean review build",
        "scope": "historical",
        "source": {
          "content_sha256": "8bf6c335662c8a15cd74d4c0d69111f6601ee4eb27809268a1bf8593c67e3f11",
          "head": "e67f56abb33861bce27f4b54e9b7d419348f94e6"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-shopping/evidence/commands.json",
          "docs/commerce-integration/2026-12-15-shopping/evidence/register.json"
        ],
        "name": "Weekly volume, 5,000 originals and verified export in one company register",
        "scope": "historical",
        "source": {
          "content_sha256": "40c96798f47e1902ffd417ee17629f6109b23fa0a7681e02c69e912044a7a6ac",
          "head": "da3aeebd20da325aa320dd58b622231c9075f548"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-shopping/evidence/native.json",
          "docs/commerce-integration/2026-12-15-shopping/evidence/commands.json"
        ],
        "name": "Final Team Lab installer timeout during German express shipping, no B01 case",
        "scope": "historical",
        "source": {
          "content_sha256": "8bf6c335662c8a15cd74d4c0d69111f6601ee4eb27809268a1bf8593c67e3f11",
          "head": "e67f56abb33861bce27f4b54e9b7d419348f94e6"
        },
        "status": "blocked"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-shopping/evidence/native.json",
          "docs/commerce-integration/2026-12-15-shopping/evidence/commands.json"
        ],
        "name": "Same final server, diagnostic index and 56 native cases, grouped reads after removal. OS separation still blocked.",
        "scope": "historical",
        "source": {
          "content_sha256": "8bf6c335662c8a15cd74d4c0d69111f6601ee4eb27809268a1bf8593c67e3f11",
          "head": "e67f56abb33861bce27f4b54e9b7d419348f94e6"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-shopping/evidence/commands.json",
          "docs/commerce-integration/2026-12-15-shopping/REPORT.md"
        ],
        "name": "C1 eligibility and strict source parity remain blocked",
        "scope": "historical",
        "source": {
          "content_sha256": "c93308b0384db9c8296a2d5f273ffcbd853432310a1283bdef0e7a903a28a0b2",
          "head": "e3d160541b3b18eb6f2cf157d0673058a24cdcb2"
        },
        "status": "blocked"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-shopping/evidence/hosted.json",
          "docs/commerce-integration/2026-12-15-shopping/verify.py",
          "docs/commerce-integration/2026-12-15-shopping/evidence/review.json"
        ],
        "name": "Historical evidence, digest verification of the private V3.1 kit and readback of draft task head",
        "scope": "historical",
        "source": {
          "content_sha256": "eef918b72b73433147c6a4cb015356c7ca70419eed7a7e4eff8c81a86815ebf0",
          "head": "eac81ed35ec7b4303c9d1317b7a0f6ccc8d8dc2a"
        },
        "status": "pass"
      }
    ]
  },
  "event_digest": "cbd2e4223b5e8ae6e2207001c30f8f68b398e2fcda54b900ba8bd68f4d8f8d90",
  "schema_version": 1
}
```
<!-- /project-memory-state -->
