# Customer handover across a Sunday cutoff

[Run record](evidence/native.json) · [Service cases](evidence/native-cycle.json) · [Compiled cases and merchant exercise](evidence/native-compiled.json) · [Earlier attempts](evidence/attempts.json) · [Timing](evidence/timing.json)

The BORVAT source was `2c70e6186761d7ae4394c29da5dd2372685c5152`. The pinned warehouse source was `582469d37d4ff3f920e009bdd9cfe9ce5a5fe2f0`. Accounting was `a2ba7f813561147ef6ea61c4cf3dc93e70ce0714`. The upstream checkouts stayed clean. The test installed the BORVAT lab extension only on disposable sites.

## Separate what was exercised

| Layer | Observation |
| --- | --- |
| Native inventory and accounting | Two fresh ERPNext test sites, actual test sales orders, reservations, delivery notes, invoices, credit and payment entries, stock and general ledger readback |
| Marketplace boundary | Compiled TanStack Start server over loopback HTTP, seven mobile browser checks and separate direct service exercises |
| Merchant-specific scenario | Direct calls to the marketplace service against both native receivers. It includes replays and a store reopen. The seller UI has a separate team-lab test against local simulations. |
| Synthetic inputs | Carrier reports and handover times, simulated provider, fee examples, reservation policy and prior transfer observations |
| Outside the exercise | Production identities, bank payouts, real seller ERP integration, legal tax invoice validity, actual carrier events or external communications |

The merchant case is the `merchantReceipts` field in the compiled record because the runner coordinates the two exercises. It is an additional service case. It does not imply a browser controlled a real accounting or warehouse process end to end.

## Ninety seconds, two weeks

Both new orders originate on 23 November. The customer on site A receives the goods at 23:59:30 Amsterdam time on Sunday 6 December 2026. A report arrives at 00:01 Monday. The customer on site B collects the goods at that same Monday instant. The UTC date alone would put both handovers on Sunday.

| Event | UTC instant | Amsterdam instant | Planned Wednesday |
| --- | --- | --- | --- |
| A handover | 6 Dec 22:59:30 | Sunday 6 Dec 23:59:30 | 16 Dec |
| A report | 6 Dec 23:01:00 | Monday 7 Dec 00:01:00 | A keeps 16 Dec |
| B arrival at pickup point | Earlier | Before collection | None |
| B collection | 6 Dec 23:01:00 | Monday 7 Dec 00:01:00 | 23 Dec |

An order can be invoiced and matched to a payment before the buyer has the goods. The test checks the absence of proceeds at that point. The external carrier is simulated. The [event model](../../../packages/commerce-server/test-shipments.mjs) records the difference between handover and the later report without adding a seller-entered backdating form.

## One company at a time

**TEST-A.** The delegated accounting route was selected when the orders were accepted. The older €20 sale was observed as paid on 2 December. The new €100 sale contributes five units. A €20 return on the older order reduces available proceeds to €80. The shop later changes its future invoice preference. The credit still points to the original delegated issuer. Independent readback finds one returned unit in quarantine, a €20 credit and a matching refund entry. The €80 forecast holds after the reconciliation. No extra debit is created.

**TEST-B.** The shop uses its own test accounting route. Two €20 units create a €40 invoice. A frozen 10% illustrative goods commission produces €36 net. The shop has a €20 ticket with no later return evidence. The test observes a €16 payment on 23 December. A millisecond before the deadline the €20 remains unavailable. At the 20-day anniversary it becomes available, and a €20 payment observation closes the example. Neither entry is a bank transaction.

| Company | Units | Invoice | Credit | Balanced vouchers |
| --- | ---: | ---: | ---: | ---: |
| TEST-A, older delegated sale | 1 | €20 | €20 | 6 |
| TEST-A, new delegated sale | 5 | €100 | €0 | 3 |
| TEST-B, seller route | 2 | €40 | €0 | 3 |

The [native issuer acknowledgment](../../../integrations/native-test/borvat_native_test/issuer.py) permits the two named fixture profiles. The [test](../../../scripts/commerce-integration/native-merchant.mjs) matches invoice, return, payment and delivery references by company and verifies the ledger and quantity. Two companies can generate similar numbers. An invoice number on its own cannot identify the legal shop.

The ordinary native suite continues to exercise reservations and replays, shipping across four countries, successive returns, mixed SKUs, a two-parcel invoice, a restart after a remote commit, and a separate accounting-link interruption. The corresponding mobile captures show [the quote](evidence/screens/native-quote.jpg), [reservation](evidence/screens/native-reserved.jpg), [shipment](evidence/screens/native-shipment.jpg), [partial return](evidence/screens/native-partial-return.jpg) and [linked test documents](evidence/screens/native-documents.jpg).

## Warehouse browser and timing

**The combined test remains blocked.** The [marketplace browser replays](REPORT.md) use a separate harness. No upstream warehouse result was replaced by a portable shop or team lab result. In the last run of the initial series, attempt 9, the marketplace completed 12 service cases, 13 compiled HTTP cases, seven mobile checks and the two-company merchant exercise. The upstream warehouse reported 55 passes and one failure. Its B01 browser test completed six scenarios before it timed out waiting 10 seconds for the return-received status to become visible. The browser reported no page errors. All 59 observed HTTP command completions in that final window returned 200. This does not tell us which responses were still pending or what the page displayed.

The bootstrap exited with code 2 and omitted its final summary and site-installation flag. The 55 and 1 counts come directly from individual case records. The separate marketplace and ERPNext records show which checks actually ran. Seven of the first nine attempts finished the marketplace checks, six hit the warehouse browser time limit, one hit the overall installer limit, one was interrupted and one stopped during preflight. None closed the full combined test successfully.

The first four runs used the earlier pilot revision `5145ee6`. The browser failed twice on the status after closing the remainder of an order and reloading. It failed twice when a shipment quantity field existed but stayed disabled at the 10-second limit. The four failures followed completed BORVAT service, HTTP, mobile and merchant checks. The [comparison](evidence/comparison.json) records 118–149 seconds from the first to the 150th observed HTTP completion in those four runs. The same measure was 93–97 seconds in three [earlier runs](../2026-12-14-continuation/NATIVE.md#fresh-build-and-exact-replay) at `f6655c2`. The upstream commits match. The BORVAT workload, time of day and concurrent work differ.

The fifth run at `c752fd7` was interrupted by a workspace restart. It has no final receipt and no exit code. The remaining disposable directory was removed. The sixth run used `2c70e61` on two CPU cores. It reached the original 900-second installation limit after the merchant check passed, with 55 completed upstream cases and no final warehouse browser receipt. The bootstrap shut down the database and Redis and removed the disposable directory. The remaining local HTTP process was stopped and checked separately. A subsequent attempt ended before any commands ran because the local ports were still in TIME_WAIT. After the four ports became free, attempt 8 used the same `2c70e61` compiled entry, all available CPU cores and no competing browser suite. All 55 reported upstream cases before B01 passed. After 10 browser scenarios a response wait hit its 10-second limit. The result does not specify which request. All 106 observed HTTP command completions in that window had status 200. There is no evidence that these completions include the awaited response.

Attempt 9 used a private memory-backed working directory for the disposable database to distinguish local storage cost from browser timing. The runner, source archives, compiled entry, fresh database requirement, time limits and assertions remained unchanged. This is a local performance comparison. It provides no evidence of persistent storage durability.

### Does the browser also stall without BORVAT orders?

An [independent run](evidence/control.json) invoked the original warehouse bootstrap directly. It used the same pinned sources, disposable memory-backed location, CPU list and browser tools. It did not install the BORVAT extension or run any BORVAT scenarios. All 55 initial cases passed. The browser completed 11 scenarios, including cancellation after picking. During the next scenario, which cancels a packed order, the check timed out waiting 10 seconds for an exact order identifier to appear after reload. It reported no page errors. The bootstrap exited with code 2.

From the file update for C02 to the final result, the HTTP log contains 140 command completions with status 200. The first 100 span 114 seconds. The observations show the warehouse browser can miss a deadline with no marketplace exercise present. The runs differ in workload, start time and host conditions. They do not rule out extra cost from the BORVAT orders or locate a single cause of the delays.

### Recheck with the packaged server

The [tenth run](evidence/headless.json) used a separate clean checkout of the same marketplace commit. It verified the private team archive against [its recorded hash](evidence/packages.json) and copied the 340 files inside `BORVAT/server` and `BORVAT/public` to the corresponding `apps/marketplace/.output` paths. The server entry digest matched attempt 9. Packaging removes machine-specific prefixes in route metadata. Every copied file was compared with the archive before and after testing. The upstream sources stayed clean and the database was new.

This run supplied Playwright's Chromium headless shell 1194 through the existing browser executable option. It kept the original 10-second browser actions and 900-second installer limit. BORVAT passed 12 service cases, 13 compiled HTTP cases, seven mobile checks and the merchant handover exercise again. The two due dates, 12 balanced vouchers, two issuer selections, refund, fee and release amounts agreed with the first record.

**The installer reached 900 seconds and exited without a final warehouse browser record.** The bootstrap returned code 2 with 55 upstream cases passed, no overall summary and no final site-installation flag. The interval between the last BORVAT receipt and the bootstrap receipt was about 217 seconds. In the three successful warehouse runs on the earlier marketplace with a different workload the corresponding recorded intervals were 324 to 342 seconds. See the [comparison](evidence/comparison.json). These clocks include other work. They do not establish a minimum duration or the cause of a delay.

The HTTP log continued to grow after the bootstrap captured its hash. Only the exact matching prefix was counted. There were 149 command completions with status 200 in that interval. The database log also contained six code 123 entries, three for each of the two tables below. There was no additional observation of their precise case windows. The bootstrap stopped MariaDB and Redis. A remaining lab HTTP process was stopped separately, a late screen capture was kept private and the scratch directory was removed. No observed lab process stayed active.

A useful next check is to time site installation, adapter work, order-list reads and each warehouse interaction independently on a qualified build host. Preserve the combined test and its original limits. No combined pass or release follows from the partial results.

### What to measure next

In the pinned warehouse code, the order list loads a native snapshot before slicing its page. The per-order controls also observe a native progress query. The batch form disables itself while that query refreshes or a mutation is pending. The paired accounting fixture reads sales orders, delivery data and batch information when assembling the snapshot. This makes the amount of work dependent on the history. The tests do not establish which individual request caused the delays. Measure request latency, database query count, order count and query overlap together before deciding between a shared read, batched loading or server-side pagination. Keep order versions and post-action refresh checks intact.

[Warehouse timing record](evidence/timing.json) includes the observed HTTP completion counts in the time window after the BORVAT record and before the upstream warehouse result. A gap between completions can contain idle time or overlapping work. It cannot be used as an individual request duration.

## Concurrent stock and order updates

Two read-only observations, attempts 3 and 6, saw six MariaDB code 123 diagnostics each. The pinned MariaDB header names the code `HA_ERR_RECORD_CHANGED`. The time windows below use the immediately preceding and following case receipts. Both attempts reported the corresponding six cases as passing.

| Last case receipt in the window | Table | Occurrences per observed run |
| --- | --- | ---: |
| O06, C01, C02 | `tabBin` | 3 |
| P07, P08, P11 | `tabSales Order` | 3 |

All twelve observed messages occurred during the upstream concurrency exercises, before the additional BORVAT service and merchant checks and well before the warehouse UI timeouts. The largest gaps between observer polls were 153.355 ms and 177.548 ms. In each run the observer missed one intermediate milestone outside the six bracketed windows. The log timestamp does not prove a specific transaction caused a conflict, retried safely or affected a later browser action. Keep transaction review separate from UI timing. No inventory balance was repaired by the observer.

Operating-system identity isolation remains **BLOCKED**. The upstream bootstrap marks the phase incomplete. The native run is local candidate evidence with an unresolved concurrency review. Never infer service separation or go-live authorization from a clean application test.

## Reproduce privately

Use the approved synthetic-only native runtime with source archives, a clean pinned warehouse checkout including its locked dependencies, a clean pinned accounting checkout and the local browser tools. The [existing runtime guide](../2026-12-14-continuation/RUNBOOK.md#engineering-replay) describes the prerequisites. Use an entirely new evidence directory, keep loopback ports 14306, 17379, 18080 and 18081 free and avoid competing browser runs. The following variables represent disposable local paths.

```sh
npm run commerce:build:connected-test
sha256sum apps/marketplace/.output/server/index.mjs
PYTHONDONTWRITEBYTECODE=1 python3 -B scripts/commerce-integration/native-bootstrap.py \
  --wms-root "$WMS" --accounting-root "$ACCOUNTING" --runtime-root "$RUNTIME" \
  --bun "$TOOLS/node_modules/@oven/bun-linux-x64/bin/bun" --browser-node "$(command -v node)" \
  --browser-executable "$CHROMIUM_PATH" \
  --playwright-module "$TOOLS/node_modules/playwright-core/index.js" \
  --output "$EVIDENCE/native-fresh"
```

For the independent control, invoke `"$WMS/verification/native_integration/bootstrap.py"` directly in place of `scripts/commerce-integration/native-bootstrap.py --wms-root "$WMS"`. Use the same remaining arguments, a new private output directory and a clean runtime. Both memory-backed runs used the CPU list `0-4`. Save an independent copy after shutdown before removing the working directory.

Record the starting source and build before the test and verify them on return. A clean rebuild may change generated asset identities. Reuse a matching compiled entry for an exact retry. Each attempt still requires new sites and databases. Check the process exit code, all subreports, the operating-system boundary, both service shutdowns and private runtime removal. Do not copy private installation files, interactive sessions, credentials or raw database logs to the repository.
