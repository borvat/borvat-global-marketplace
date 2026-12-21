# Inventory integrity and warehouse experiments

The private inventory procedure and the native test warehouse are different systems. No exercise contacts a selling account or a live database. For each trial, consult the [command ledger](evidence/commands.json) and its input revision. The results below describe engineering checkpoints. A later clean replay has its own record.

## Cancellation racing the first reservation

The first controls reproduced gaps in the integrated inventory draft. Stopping a local order did not imply that a delayed request could never reach the other system. Retrying after a lost response could also leave a quantity held. This matters when an order spans more than one shop.

1. Capture the precise inventory obligation before any remote-style operation. Serialize local changes for that order. Resolve uncertainty by looking up the exact operation, never by assuming a failed request had no effect.
2. Distinguish compensation of one attempt from definitive closure. Compensation allows a retry. Closing a cancelled order is durable even if no earlier reservation exists. The local ledger first records the need for closure. A restart can finish incomplete work. Even a null receipt requires positive evidence of closure.
3. In the [candidate procedure](../../../scripts/commerce-integration/inventory-lab/README.md), acquire the order and offer identity in a consistent order, then lock the offer and receipt. Confirm authority and wall time after waiting. A transaction-start timestamp could already be stale. Retain the identity while stock is held or committed. Withdrawing a price cannot prevent a compensating release.
4. Require the exact frozen set of committed lines before the simulated payment path. A failed second shop cannot leave the first one silently reserved. A late acknowledgment cannot reopen a cancelled obligation. Legacy bindings require individual reconciliation before any transition.

`inv-lock-expiry-red` and `inv-lock-identity-red` include independent sessions and observed lock dependencies. `inv-late-control` reproduced cancellation by another worker before a first request. `inv-lock-native-b`, `inv-lock-pglite-b` and `inv-lock-app-b` respectively covered 25 PostgreSQL tests, six embedded controls and 21 application tests. `inv-accept-all` covered 336 service cases at that revision. The reviewed SQL is outside hosted migrations. It requires a separate plan for existing reservations, authorization, privacy, retention and a staged migration. The old deployment contract has not been silently upgraded.

## Reproducing the database exercises

The native SQL checks use a disposable PostgreSQL cluster on a private Unix socket, empty listen addresses and generated roles. The harness requires an unprivileged user and explicit binary and temporary directories. The local run extracted Debian PostgreSQL 17.12 into a private directory. The packages were checked against the trixie amd64 package list and signed InRelease before extraction. No system service or cluster was installed. Each fixture admits only reviewed statements from content-pinned sources. None replays the original migration directory. The embedded PGlite 0.6.3 runs supplement the independent-session checks.

The other scoped experiments include [store facts](../../../scripts/commerce-integration/store-lab/README.md), [intake review](../../../scripts/commerce-integration/intake-lab/README.md), [public trading names](../../../scripts/commerce-integration/name-lab/README.md), [private support](../../../scripts/commerce-integration/support-lab/README.md) and [external dispatch](../../../scripts/commerce-integration/dispatch-lab/README.md). Their procedure names, fixture grants and negative controls are local only. An application's type declaration does not establish that a database has an installed feature.

## Two native sites

The experiment keeps the [original warehouse control](../2026-12-15-receipts/NATIVE.md) and the [later reader comparison](../2026-12-15-shopping/NATIVE.md) distinct. Both sites were fresh, synthetic and local. The warehouse, accounting and runtime sources were checked before and after the trials. The default browser timing threshold and upstream application files stayed intact.

| Trial | Changes during the browser run | Outcome |
| --- | --- | --- |
| `erp-first-control` | Original, no diagnostic index | 55 of 56 checks. B01 timed out after 14 scenarios waiting for the original confirmation. |
| `erp-first-measured` | None | Port preflight stopped this attempt. |
| `erp-second-measured` | Instrumented original and one temporary index on site A | 56 of 56 including 20 B01 scenarios. The index was removed before the paired comparison. |
| `erp-group-reader-a` | Alternate grouped reader, no index | 56 of 56 including the same 20 B01 scenarios, the native cycle and the compiled HTTP checks. |

The opt-in alternate profile requires explicit measurement, paired checks and a private two-site fixture. It is incompatible with the temporary index. The test hook preserves the original public request path, identity, authorization, retry and log handling. It substitutes a grouped lookup only for the measured empty snapshot in the specified test profile. The pinned source and projection are checked before substitution. The experiment cannot register a general application endpoint or change the upstream package.

The paired comparison alternates the original and grouped reads three times each. It compares field values, types and list positions, checks a contended lock and release and fingerprints the original command table across rollback. The groups contain at most 64 items. At `erp-group-reader-a`, 133 grouped statements were observed during the browser profile. With the browser complete and no index present, the two full read comparisons had these medians.

| Fresh fixture | Orders | Stock items | Movements | GL rows | Original | Grouped |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 59 | 8 | 124 | 218 | 4,143.977 ms | 481.788 ms |
| B | 5 | 5 | 21 | 80 | 88.366 ms | 56.932 ms |

Both projections were equal, with 712 and 55 command rows intact. The independent index trial had 709 and 55 command rows. At the end of that run the paired medians on A were 4,721.142 ms and 758.872 ms. On B they were 67.549 ms and 64.764 ms. Only paired reads on the same fixture support a direct comparison. The apparent benefit varies with the fixture. The original browser failure and the outstanding operating-system isolation gate remain independent of successful diagnostics. Neither diagnostic is enabled in the application.

## Replay after validating the native document source

Both `erp-fixed-control` and `erp-fixed-measured` used separate fresh pairs of sites, the same compiled server at `219470b` and the unchanged upstream browser. [The site report](evidence/native.json) records the server and browser hashes. All twelve service checks and thirteen compiled checks passed in both. The merchant case corroborated the originals for €20 and €100 for company A and the €40 self-issued sale for company B. Only A's two originals counted in the optional estimate. The €20 credit added no new original. The handovers on opposite sides of the Amsterdam week boundary led to 16 December and 23 December.

- In the original profile 55 out of 56 warehouse checks passed. B01 completed 14 scenarios and stopped at its original 10 second confirmation timeout. The earlier `erp-uploaded-control` had stopped before B01, at the merchant document check described in [the receipt report](RECEIPTS.md#when-the-issuing-system-supplies-the-number).
- The instrumented profile had one temporary index on site A during B01. All 56 checks passed including 20 B01 scenarios. The index was removed before the paired tests. Comparing the complete snapshot without that index on A, three reads per method gave medians of 4,985.635 ms and 720.687 ms, original and grouped respectively. The 59 orders and 711 command rows agreed. On B with 5 orders and 55 command rows the corresponding medians were 87.029 ms and 85.202 ms. The latter is a small observed difference on a small fixture.
- In the [service case](../../../scripts/commerce-integration/native-cycle.mjs) two customer orders competed for one unit of the same seller's offer. Exactly one succeeded. The separate [rollback test](../../../integrations/native-test/borvat_native_test/stock_retry.py) retried a stale command, replayed the winning reservation and its cancellation, and rejected picking against the cancelled order. The physical unit remained. No second reservation or picking line remained.

The runner reported clean shutdown of the temporary services, disposal of the private runtime and the same upstream sources after each trial. OS identity isolation stayed blocked. A passing alternative does not establish that the original confirmation is ready for release.

### The third fresh pair without the temporary index

`erp-fixed-grouped` used the same server and upstream browser as the other two corrected trials. A test-only alternate projection grouped reads for 133 browser requests, each involving 49 to 58 orders. This profile passed 56 warehouse cases including 20 B01 scenarios, the twelve service cases, thirteen compiled cases and the merchant checks. It also reproduced the last-unit rollback and cancellation results. The site pair was discarded and both services stopped cleanly.

The complete read comparison on these two databases used three observations per method on each site. All fields and row positions were identical. The command tables stayed intact.

| Site | Orders | Movements | GL rows | Commands | Original median | Grouped median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 59 | 120 | 214 | 710 | 4,510.117 ms | 625.163 ms |
| B | 5 | 21 | 80 | 55 | 81.541 ms | 106.158 ms |

On the larger fixture the alternate read saved about 3.88 seconds. On the smaller one it took about 25 ms longer. Neither observation establishes a generally useful switch point. A future study should measure more order counts and concurrent workloads, while preserving the original control and recording both wins and regressions. The grouped reader remains confined to the experiment. No production query, index or timeout changed.
