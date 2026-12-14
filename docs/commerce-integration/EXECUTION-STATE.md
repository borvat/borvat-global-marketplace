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
      "Original text parity differs intentionally. The 69 missing original binaries remain unresolved.",
      "Formal C1 gate ineligible. Hosted jobs have no executed steps on the tested revision. No release approval or selected production foundation.",
      "Native OS identity isolation remains blocked. Six storage diagnostics were observed per full run. The new traces establish timing only."
    ],
    "deployment": {
      "status": "unverified"
    },
    "evidence": [
      "docs/commerce-integration/2026-12-14-continuation/REPORT.md",
      "docs/commerce-integration/2026-12-14-continuation/RUNBOOK.md",
      "docs/commerce-integration/2026-12-14-continuation/ACCEPTANCE.md",
      "docs/commerce-integration/2026-12-14-continuation/NATIVE.md",
      "docs/commerce-integration/2026-12-14-continuation/SHA256SUMS",
      "docs/commerce-integration/2026-12-14-continuation/evidence/source.json",
      "docs/commerce-integration/2026-12-14-continuation/evidence/commands.json",
      "docs/commerce-integration/2026-12-14-continuation/verify.py",
      "docs/commerce-integration/2026-12-14-continuation/evidence/coverage.json",
      "docs/commerce-integration/2026-12-14-continuation/evidence/packages.json"
    ],
    "id": "eu-marketplace-20261214-delivery-continuation",
    "next_steps": [
      "Use the report, native notes, runbook, offline verifier and exact tested source to reproduce the bounded results. Keep prior attempts and release holds visible.",
      "Resolve financial ownership, legal seller and tax duties, product rights, jurisdiction review and actual release criteria.",
      "Exercise approved sandbox tenants end to end. Qualify stock conflicts, database topology, identity isolation, backed-up restoration, payment, settlement and carrier effects under agreed load."
    ],
    "recorded_at": "2026-12-14T08:53:24Z",
    "schema_version": 1,
    "source": {
      "content_sha256": "44a06b2deb407b8edbe475a7de3a109703f09a91620622d9a0fe1cf37858c01f",
      "head": "3394fbbe36c35b0d6f3fa055b85ace69601b106b"
    },
    "status": "partial",
    "summary": "Second four-market continuation on feature/borvat-signature. Executable f6655c2 supports shoppable city scenes, delivered budgets, exact-offer comparison, bounded basket optimization with consent, private list transfers, reviewed matching, tariffs and price sheets, recalls, parcel and return lineage, withdrawal, support and reviews. Local reconciliation covers missing receipts, shortfalls, late captures and annual synthetic examples. The clean build, application, service, three browser engines and ERPNext stock and accounting rehearsals have separate evidence. A fresh connected rebuild changed five generated entries. An independent replay used all 339 original output files. Payment and carrier effects are simulated. Upstream receipt timing does not establish transaction attribution. All 35 formal acceptance states remain open. Documentation and one inactive lesson candidate follow the tested commit.",
    "tests": [
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-continuation/evidence/logs/types-unit.txt",
          "docs/commerce-integration/2026-12-14-continuation/evidence/logs/service.txt"
        ],
        "name": "App type check and 136 app tests, 224 service tests",
        "scope": "historical",
        "source": {
          "content_sha256": "7b1c366bbd777d1eb2300fcc0c936e0f86d5641e81f8badbced8a8531f889bf3",
          "head": "f6655c2ba1a562e123725fe989a6098dc2b84d9d"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-continuation/evidence/lint.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/emission.json"
        ],
        "name": "Scoped and full strict ESLint plus historical compiled-emission comparison",
        "scope": "historical",
        "source": {
          "content_sha256": "7b1c366bbd777d1eb2300fcc0c936e0f86d5641e81f8badbced8a8531f889bf3",
          "head": "f6655c2ba1a562e123725fe989a6098dc2b84d9d"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-continuation/evidence/commands.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/local.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/markets.json"
        ],
        "name": "Default, connected and isolated builds, HTTP checks, extracted local profile, and seven market journeys",
        "scope": "historical",
        "source": {
          "content_sha256": "7b1c366bbd777d1eb2300fcc0c936e0f86d5641e81f8badbced8a8531f889bf3",
          "head": "f6655c2ba1a562e123725fe989a6098dc2b84d9d"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-continuation/evidence/portable-chromium.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/portable-firefox.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/portable-webkit.json"
        ],
        "name": "Portable document in Chromium, Firefox and WebKit. Alternative display languages included separately.",
        "scope": "historical",
        "source": {
          "content_sha256": "7b1c366bbd777d1eb2300fcc0c936e0f86d5641e81f8badbced8a8531f889bf3",
          "head": "f6655c2ba1a562e123725fe989a6098dc2b84d9d"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-continuation/evidence/connected.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/lab.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/prices.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/matching.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/transfer.json"
        ],
        "name": "Compiled connected buyer, two shops, invitation, price and GTIN decisions, linked transfer and returns",
        "scope": "historical",
        "source": {
          "content_sha256": "7b1c366bbd777d1eb2300fcc0c936e0f86d5641e81f8badbced8a8531f889bf3",
          "head": "f6655c2ba1a562e123725fe989a6098dc2b84d9d"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-continuation/evidence/recovery.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/shortfall.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/late.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/day.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/annual.json"
        ],
        "name": "Lookup-only recovery, shortfall, expiry, day and year rehearsals",
        "scope": "historical",
        "source": {
          "content_sha256": "7b1c366bbd777d1eb2300fcc0c936e0f86d5641e81f8badbced8a8531f889bf3",
          "head": "f6655c2ba1a562e123725fe989a6098dc2b84d9d"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-continuation/evidence/native.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/native-cycle.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/native-compiled.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/warehouse-timing.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/build-comparison.json"
        ],
        "name": "Fresh native stock, accounting, mobile, rebuilt and identical-output exercises with simulated provider messages",
        "scope": "historical",
        "source": {
          "content_sha256": "7b1c366bbd777d1eb2300fcc0c936e0f86d5641e81f8badbced8a8531f889bf3",
          "head": "f6655c2ba1a562e123725fe989a6098dc2b84d9d"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-continuation/evidence/combinations.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/capacity.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/restore.json"
        ],
        "name": "20,000 baskets, 50 concurrent simulated buyers and interrupted three-file restoration",
        "scope": "historical",
        "source": {
          "content_sha256": "7b1c366bbd777d1eb2300fcc0c936e0f86d5641e81f8badbced8a8531f889bf3",
          "head": "f6655c2ba1a562e123725fe989a6098dc2b84d9d"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-continuation/evidence/logs/historic.txt",
          "docs/commerce-integration/2026-12-14-continuation/evidence/logs/completeness.txt",
          "docs/commerce-integration/2026-12-14-continuation/evidence/logs/evolution.txt"
        ],
        "name": "Exact historical text comparison and original binary completeness",
        "scope": "historical",
        "source": {
          "content_sha256": "7b1c366bbd777d1eb2300fcc0c936e0f86d5641e81f8badbced8a8531f889bf3",
          "head": "f6655c2ba1a562e123725fe989a6098dc2b84d9d"
        },
        "status": "fail"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14-continuation/evidence/hosted.json",
          "docs/commerce-integration/2026-12-14-continuation/evidence/logs/release-hold.txt"
        ],
        "name": "Hosted preparation workflow and C1 eligibility check",
        "scope": "historical",
        "source": {
          "content_sha256": "7b1c366bbd777d1eb2300fcc0c936e0f86d5641e81f8badbced8a8531f889bf3",
          "head": "f6655c2ba1a562e123725fe989a6098dc2b84d9d"
        },
        "status": "blocked"
      }
    ]
  },
  "event_digest": "5dba3692bfb36716f0884474235adbab9133f269320dd1e338c2bd3780265323",
  "schema_version": 1
}
```
<!-- /project-memory-state -->
