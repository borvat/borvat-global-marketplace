# BORVAT execution state

## 14 December 2026 · four-market continuation

Use the [review at `f6655c2`](2026-12-14-continuation/REPORT.md) and [open acceptance cases](2026-12-14-continuation/ACCEPTANCE.md). The draft is on `feature/borvat-signature`. Disposable exercises cover independent shops, stock movements, returns, invoice and payment recovery. Test payments and carrier events remain simulated. The release decision is open. Read the managed event below for the recorded source and remaining actions. The dated hosting notes that follow describe earlier work only.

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
      "The original source parity check records deliberate changes. 69 originals remain unavailable. Legacy full-app ESLint and the historical stage gate remain open.",
      "Formal acceptance, OS identity isolation, independent commercial and legal review, fulfilment and provider sign-offs are outstanding."
    ],
    "deployment": {
      "status": "unverified"
    },
    "evidence": [
      "docs/commerce-integration/2026-12-14/REPORT.md",
      "docs/commerce-integration/2026-12-14/ACCEPTANCE.md",
      "docs/commerce-integration/2026-12-14/RUNBOOK.md",
      "docs/commerce-integration/2026-12-14/NATIVE.md",
      "docs/commerce-integration/2026-12-14/SHA256SUMS",
      "docs/commerce-integration/2026-12-14/evidence/commands.json",
      "docs/commerce-integration/2026-12-14/evidence/source.json",
      "docs/commerce-integration/2026-12-14/evidence/packages.json"
    ],
    "id": "borvat-eu-storefront-rehearsal-20261214",
    "next_steps": [
      "Use the dated report, runbook and 35-case map for review. Rehearse with owners of the four markets. Audit the missing source assets and language, content and accessibility claims.",
      "Resolve financial foundation, operator responsibility, PSP, tax and delivery contracts before integrating any real funds, inventory, communications or production identity.",
      "Reproduce the pinned native tests under independently isolated sites. Correlate the MariaDB 123 diagnostics by transaction. Qualify restoration across services before a controlled release review."
    ],
    "recorded_at": "2026-12-14T00:16:06Z",
    "schema_version": 1,
    "source": {
      "content_sha256": "e8bab464c966aa4abcfec5658550350fef7d06b04accda8c744e994d84d37716",
      "head": "81f2703f28ba8613041087bf73692d600f4b40ab"
    },
    "status": "partial",
    "summary": "Built the four-country BORVAT review branch from ed2c31f. The storefront starts in Dutch with German and French market defaults, separate Belgian language selection, optional English and Arabic, multi-seller offers, comparison, explicit basket alternatives and delivery quotes. Order recovery, support, returns, refunds, moderated reviews, third-shop admission, safety and accounting were exercised under synthetic identities. Three local formats were built and tested. A separate pinned ERPNext run exercised both native components including a mobile purchase and a partial credit. All provider effects remained simulated. No live sale, remote migration, main merge or deployment. Receipts describe 1774b0b, followed only by documentation and continuity changes.",
    "tests": [
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14/evidence/logs/types-unit.txt",
          "docs/commerce-integration/2026-12-14/evidence/logs/service.txt",
          "docs/commerce-integration/2026-12-14/evidence/logs/native-fee.txt"
        ],
        "name": "npm run commerce:test:unit, commerce:test:service and commerce:test:delivery",
        "scope": "historical",
        "source": {
          "content_sha256": "dc32d7ff3324f61d20a0236e3abd63b51c9b37af6bffa0aa41ec1b22feb2db16",
          "head": "1774b0bba5f8899f1e37df2a9ec05d379b214718"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14/evidence/logs/evolution.txt",
          "docs/commerce-integration/2026-12-14/evidence/logs/sources.txt",
          "docs/commerce-integration/2026-12-14/evidence/logs/guard.txt",
          "docs/commerce-integration/2026-12-14/evidence/logs/foundation.txt",
          "docs/commerce-integration/2026-12-14/evidence/logs/journal.txt",
          "docs/commerce-integration/2026-12-14/evidence/logs/prototype.txt",
          "docs/commerce-integration/2026-12-14/evidence/logs/money.txt",
          "docs/commerce-integration/2026-12-14/evidence/logs/buyer.txt",
          "docs/commerce-integration/2026-12-14/evidence/logs/memory.txt"
        ],
        "name": "npm run commerce:source-review, commerce:test:source, foundation:check, test:foundation, test:integration-journal, test:prototype, test:core-money, buyer and memory tests",
        "scope": "historical",
        "source": {
          "content_sha256": "dc32d7ff3324f61d20a0236e3abd63b51c9b37af6bffa0aa41ec1b22feb2db16",
          "head": "1774b0bba5f8899f1e37df2a9ec05d379b214718"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14/evidence/commands.json",
          "docs/commerce-integration/2026-12-14/evidence/logs/http-default.txt",
          "docs/commerce-integration/2026-12-14/evidence/logs/http-iso.txt",
          "docs/commerce-integration/2026-12-14/evidence/isolated.json",
          "docs/commerce-integration/2026-12-14/evidence/local.json",
          "docs/commerce-integration/2026-12-14/evidence/markets.json",
          "docs/commerce-integration/2026-12-14/evidence/portable-chromium.json",
          "docs/commerce-integration/2026-12-14/evidence/portable-firefox.json",
          "docs/commerce-integration/2026-12-14/evidence/portable-webkit.json"
        ],
        "name": "npm run commerce:build profiles, HTTP, package and isolated, local, portable and market browser checks",
        "scope": "historical",
        "source": {
          "content_sha256": "dc32d7ff3324f61d20a0236e3abd63b51c9b37af6bffa0aa41ec1b22feb2db16",
          "head": "1774b0bba5f8899f1e37df2a9ec05d379b214718"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14/evidence/connected.json",
          "docs/commerce-integration/2026-12-14/evidence/lab.json"
        ],
        "name": "npm run commerce:test:connected and commerce:test:lab with local simulators",
        "scope": "historical",
        "source": {
          "content_sha256": "dc32d7ff3324f61d20a0236e3abd63b51c9b37af6bffa0aa41ec1b22feb2db16",
          "head": "1774b0bba5f8899f1e37df2a9ec05d379b214718"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14/evidence/capacity.json"
        ],
        "name": "npm run commerce:test:capacity, flat and grouped local fixtures with restore",
        "scope": "historical",
        "source": {
          "content_sha256": "dc32d7ff3324f61d20a0236e3abd63b51c9b37af6bffa0aa41ec1b22feb2db16",
          "head": "1774b0bba5f8899f1e37df2a9ec05d379b214718"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14/evidence/native.json",
          "docs/commerce-integration/2026-12-14/evidence/native-compiled.json",
          "docs/commerce-integration/2026-12-14/evidence/native-cycle.json"
        ],
        "name": "Native test bootstrap, compiled HTTP and mobile ERPNext test sites with simulated payment",
        "scope": "historical",
        "source": {
          "content_sha256": "dc32d7ff3324f61d20a0236e3abd63b51c9b37af6bffa0aa41ec1b22feb2db16",
          "head": "1774b0bba5f8899f1e37df2a9ec05d379b214718"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14/evidence/lint.json",
          "docs/commerce-integration/2026-12-14/evidence/commands.json"
        ],
        "name": "ESLint targeted 83 files",
        "scope": "historical",
        "source": {
          "content_sha256": "dc32d7ff3324f61d20a0236e3abd63b51c9b37af6bffa0aa41ec1b22feb2db16",
          "head": "1774b0bba5f8899f1e37df2a9ec05d379b214718"
        },
        "status": "pass"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14/evidence/lint.json",
          "docs/commerce-integration/2026-12-14/evidence/logs/full-eslint.txt"
        ],
        "name": "App-wide ESLint on retained legacy tree",
        "scope": "historical",
        "source": {
          "content_sha256": "dc32d7ff3324f61d20a0236e3abd63b51c9b37af6bffa0aa41ec1b22feb2db16",
          "head": "1774b0bba5f8899f1e37df2a9ec05d379b214718"
        },
        "status": "fail"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14/evidence/logs/historic.txt",
          "docs/commerce-integration/2026-12-14/evidence/logs/completeness.txt"
        ],
        "name": "npm run source:check and source:require-complete",
        "scope": "historical",
        "source": {
          "content_sha256": "dc32d7ff3324f61d20a0236e3abd63b51c9b37af6bffa0aa41ec1b22feb2db16",
          "head": "1774b0bba5f8899f1e37df2a9ec05d379b214718"
        },
        "status": "fail"
      },
      {
        "evidence": [
          "docs/commerce-integration/2026-12-14/evidence/logs/release-hold.txt"
        ],
        "name": "npm run stage:status",
        "scope": "historical",
        "source": {
          "content_sha256": "dc32d7ff3324f61d20a0236e3abd63b51c9b37af6bffa0aa41ec1b22feb2db16",
          "head": "1774b0bba5f8899f1e37df2a9ec05d379b214718"
        },
        "status": "blocked"
      }
    ]
  },
  "event_digest": "e6b81def00dfd7e48b51896a0e4bc42a969b06f4ec04061241e17e6668d30d76",
  "schema_version": 1
}
```
<!-- /project-memory-state -->
