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
      "Default warehouse B01 has two failed controls. The optional temporary index is diagnostic. OS identity isolation is BLOCKED and phase_complete is false.",
      "Formal C1 authorisation and financial foundation evidence are missing. A01\u2013A35 remain NOT_RUN. Original byte parity fails and 69 binary assets are unresolved.",
      "GitHub reported a billing lock before all four jobs at the task revision could start. Local results cannot certify hosted CI, legal or production operation."
    ],
    "deployment": {
      "status": "unverified"
    },
    "evidence": [
      "docs/commerce-integration/2026-12-15-receipts/REPORT.md",
      "docs/commerce-integration/2026-12-15-receipts/RUNBOOK.md",
      "docs/commerce-integration/2026-12-15-receipts/SUPPORT.md",
      "docs/commerce-integration/2026-12-15-receipts/INVOICES.md",
      "docs/commerce-integration/2026-12-15-receipts/NATIVE.md",
      "docs/commerce-integration/2026-12-15-receipts/evidence/commands.json",
      "docs/commerce-integration/2026-12-15-receipts/evidence/native.json",
      "docs/commerce-integration/2026-12-15-receipts/evidence/package-v5.json",
      "docs/commerce-integration/2026-12-15-receipts/evidence/kit-v2.json",
      "docs/commerce-integration/2026-12-15-receipts/evidence/portfolio.json",
      "docs/commerce-integration/2026-12-15-receipts/evidence/hosted.json",
      "docs/engineering/INNOVATION.md"
    ],
    "id": "borvat-platform-contacts-receipts-invoice-weeks-20261215",
    "next_steps": [
      "Use the 15 December runbook for fictional role comparisons. Obtain authority before inviting merchants or using customer data. Test comprehension, time and error rates in the four markets.",
      "Check original media hashes and get a formal foundation decision. Reproduce isolated native identities with the upstream owners. Evaluate bounded history reads, locks, write cost, rollback and performance without the temporary trial index.",
      "Before commercial adoption validate fiscal authority by legal seller, provider costs at the last band, multiple outlets, late corrections, credit semantics, agreement and dispute handling. Keep cash, production and notifications disabled.",
      "Replace disposable contact keying only after independent privacy and recovery review. Validate real authentication, carrier evidence and scoped notices with authorised sandbox providers."
    ],
    "recorded_at": "2026-12-15T08:13:08Z",
    "schema_version": 1,
    "source": {
      "content_sha256": "49becd6d695a8cce52eb4e247919765b54117bf37ae030e05554be4de4a7afbc",
      "head": "5b9f72a6bd9f71fef0192930ec6f79c1f8495f9f"
    },
    "status": "partial",
    "summary": "V1.1 recorded. The V2 private lab at 5d02d53 covers signed customer possession, independent correction, 20-day holds, BORVAT-first support with a separate merchant inbox and protected new guest contacts. Optional delegated issuance preview counts each verified original once by Amsterdam issue week. Ten free inside the first 25 per legal seller, then marginal 7/5/4/3/2 EUR cents. Seller CSV reconciled 1,001 originals to EUR 33.57 after a credit. No deduction. Native controls retained B01 failure. A reversible laboratory index enabled the full browser sequence. The tenth installer timed out after recording all cases. Trial 11 repeated on the same clean input. Native OS isolation and formal release remain blocked. Use the historical records for each tested revision. The separate workbook and standalone pages use fictional inputs only. No live processor, customer data, tax invoice, money movement, deployment or merge.",
    "tests": [
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-receipts/evidence/commands.json"
        ],
        "name": "Commerce service 305, frontend 156, delivery 39, buyer account 3, type and lint checks",
        "scope": "historical",
        "source": {
          "content_sha256": "9d0246377ac7f92d54446c849507dc4d10f24808b3a03a5d9576f4e0cb7b7457",
          "head": "5d02d53fd4a9e08912921f2433ec04f8db7ba73a"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-receipts/evidence/commands.json",
          "docs/commerce-integration/2026-12-15-receipts/evidence/browser.json"
        ],
        "name": "Connected guest, support and referral, receipt loss, merchant profiles and seven isolated storefront configurations",
        "scope": "historical",
        "source": {
          "content_sha256": "9d0246377ac7f92d54446c849507dc4d10f24808b3a03a5d9576f4e0cb7b7457",
          "head": "5d02d53fd4a9e08912921f2433ec04f8db7ba73a"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-receipts/evidence/commands.json",
          "docs/commerce-integration/2026-12-15-receipts/evidence/volume.json",
          "docs/commerce-integration/2026-12-15-receipts/evidence/settlement.json"
        ],
        "name": "node scripts/commerce-integration/invoice-volume.mjs and independent settlement replay on synthetic data",
        "scope": "historical",
        "source": {
          "content_sha256": "9d0246377ac7f92d54446c849507dc4d10f24808b3a03a5d9576f4e0cb7b7457",
          "head": "5d02d53fd4a9e08912921f2433ec04f8db7ba73a"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-receipts/evidence/commands.json",
          "docs/commerce-integration/2026-12-15-receipts/evidence/browser.json"
        ],
        "name": "Offline issue worksheet in three browser engines and two reading directions",
        "scope": "historical",
        "source": {
          "content_sha256": "00b212481b0e381efebca9c0456e1fe0d274368ece39d62171e712f6474072f8",
          "head": "605bfdbe51819e412cb9af294013985a9d57295a"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-receipts/evidence/commands.json",
          "docs/commerce-integration/2026-12-15-receipts/evidence/portfolio.json"
        ],
        "name": "13-week workbook, independent Calc recomputation against company-week cents, invalid input suppression",
        "scope": "historical",
        "source": {
          "content_sha256": "191a9493b95af517d4d401054e761a46adfac048008d6d8fbb4d778feaa0a4a7",
          "head": "5d02d53fd4a9e08912921f2433ec04f8db7ba73a"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-receipts/NATIVE.md",
          "docs/commerce-integration/2026-12-15-receipts/evidence/native.json"
        ],
        "name": "Original unindexed WMS and local accounting wrapper, B01 failed at ten seconds",
        "scope": "historical",
        "source": {
          "content_sha256": "c08a1d4ae263b440b0d1c065298d48b954d3bbd0af0dc0bf5f1a7d4b7ab22449",
          "head": "912e85504fc2ae8005e2eabe70a2b30e843d828f"
        },
        "status": "blocked"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-receipts/NATIVE.md",
          "docs/commerce-integration/2026-12-15-receipts/evidence/native.json"
        ],
        "name": "V2 native installer, case file complete but original 900 second parent timer expired",
        "scope": "historical",
        "source": {
          "content_sha256": "9d0246377ac7f92d54446c849507dc4d10f24808b3a03a5d9576f4e0cb7b7457",
          "head": "5d02d53fd4a9e08912921f2433ec04f8db7ba73a"
        },
        "status": "blocked"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-receipts/NATIVE.md",
          "docs/commerce-integration/2026-12-15-receipts/evidence/native.json"
        ],
        "name": "Same V2 server with temporary diagnostic index and transaction checks. Wrapper exit only. OS isolation still blocked.",
        "scope": "historical",
        "source": {
          "content_sha256": "9d0246377ac7f92d54446c849507dc4d10f24808b3a03a5d9576f4e0cb7b7457",
          "head": "5d02d53fd4a9e08912921f2433ec04f8db7ba73a"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-receipts/evidence/commands.json",
          "docs/commerce-integration/2026-12-15-receipts/REPORT.md"
        ],
        "name": "C1 stage status and immutable parity checks remain closed",
        "scope": "historical",
        "source": {
          "content_sha256": "b9fd6e6562013f9e11b55c7469e98720cf09e6a528148ac9ff62375153db5f7c",
          "head": "5d02d53fd4a9e08912921f2433ec04f8db7ba73a"
        },
        "status": "blocked"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-15-receipts/evidence/hosted.json",
          "docs/commerce-integration/2026-12-15-receipts/evidence/planner-kit.json",
          "docs/commerce-integration/2026-12-15-receipts/REPORT.md",
          "docs/commerce-integration/2026-12-15-receipts/verify.py"
        ],
        "name": "Historical evidence, both private archive digests and branch readback at task commit",
        "scope": "historical",
        "source": {
          "content_sha256": "9ea5da49fdfc6fe83bdb82a40b529c331540753572804805cfa7e3b51190b5d3",
          "head": "5b9f72a6bd9f71fef0192930ec6f79c1f8495f9f"
        },
        "status": "pass"
      }
    ]
  },
  "event_digest": "d54c1ddbe90154393848cd7f5fc5fd2c3a531263668bb3f118306f90add7648a",
  "schema_version": 1
}
```
<!-- /project-memory-state -->
