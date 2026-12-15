# How many times does the warehouse ask the same question?

15 December 2026 · [Review](REPORT.md) · [Earlier unmodified control](../2026-12-15-receipts/NATIVE.md) · [Measurements](evidence/native.json) · [Checks and source identity](evidence/commands.json)

## Scope of the result

On the earlier original warehouse profile, a browser with 14 completed scenarios could not see the closed remainder within the fixed deadline. The diagnostic index helped the full browser cycle in a disposable database. The question here is whether the shipment-batch check itself needs one database query for every order.

The [comparison](../../../integrations/native-test/borvat_native_test/batch_reads.py) runs after the browser is finished **and after removal of its diagnostic index**. It compares all selected orders on two newly installed synthetic sites. It never replaces the method used during that browser cycle. The test binds company, source and order values, groups at most 64 order references and uses locking reads followed by rollback. It checks the truth value per order against the original query. The private command table's original values and columns must have the same digest at the end.

For each site the test alternates three original and three grouped runs. A second connection probes contention for a known matching row, then checks again after release. This is a narrow lock observation. A grouped scan can still lock different ranges, wait longer for unrelated activity, consume more memory or deadlock in a different order. No customer-facing latency, warehouse throughput or concurrency target was established.

## Attempts with the original time limits

1. The existing browser reached all 20 scenarios. The new post-browser contention check encountered the database driver's specific exception. The overall run was blocked. The correction handles only an operational error with the expected lock code. Unexpected exceptions still fail.
2. The private port was busy. The preflight stopped before installation.
3. Two new sites completed the corrected measurement. The test server was extracted from the earlier instrumented shop build.
4. The next executable shop build repeated it, including the public offer code.
5. The final shop was first attempted alongside other browser and packaging jobs. The installer exceeded 900 seconds. The warehouse case file retained 55 passes. The compiled run recorded two failures, including the German express shipping assertion. A lookup failed with HTTP 500 and a local database connection error in the same second as shutdown. There is no B01 or batch result for this attempt. Concurrent CPU load is a possible contributor. No causal inference or passing result was substituted.
6. We compared the final V3.1 server and public assets again, then repeated the entire run with two new sites and the other test workloads stopped. It completed in 509.34 seconds under the unchanged limit. The earlier failed assertion and all 13 compiled checks passed on this attempt. There were 12 service checks, 56 warehouse cases including 20 B01 browser scenarios, and no B01 page error. The same final kit digest is in [the archive evidence](evidence/review.json).

## Results after the temporary index was removed

| Attempt | Site | Orders with a batch / total | SQL questions per method | Original median | Grouped median |
| --- | --- | ---: | --- | ---: | ---: |
| 3 | A | 15 / 59 | 59 to 1 | 3,292.041 ms | 101.400 ms |
| 3 | B | 1 / 5 | 5 to 1 | 0.899 ms | 0.236 ms |
| 4 | A | 15 / 59 | 59 to 1 | 3,784.295 ms | 69.044 ms |
| 4 | B | 1 / 5 | 5 to 1 | 1.576 ms | 0.331 ms |
| 6 | A | 15 / 59 | 59 to 1 | 3,942.089 ms | 76.188 ms |
| 6 | B | 1 / 5 | 5 to 1 | 1.338 ms | 0.313 ms |

These numbers time only the shipment flag lookups in a test transaction. The 59 orders were checked against 710 command rows on site A in the last trial. Site B had 55 rows. The paired test uses a new transaction each time, in original/grouped, grouped/original, original/grouped order. There were no differing order answers. Each method blocked the second connection's immediate lock on the chosen matching row until rollback on each site.

Separately, during the browser cycle with the disposable index, all 134 measured snapshot requests finished. The median request-hook interval was 521.26 ms, the 95th percentile 989.96 ms, and the median count 1,702 SQL questions. Other queries still dominate the total number. No end-to-end speed improvement is inferred from the later comparison.

The distinct last-unit exercise also completed. One active reservation survived contention. The other attempt was rejected. A cancelled pick was refused. Repeating the successful reservation and cancellation returned the original results. The final state returned to one physical unit, zero active reservations and zero active orders. The test did not move money or issue a legal document.

## Reproduce or discard

Use the [previous native setup and command](../2026-12-15-receipts/RUNBOOK.md) with the added flag `--compare-batch-reads` after `--measure-reads --trial-index --verify-stock-retry`. Use a separate private output path each time and a clean source snapshot. Keep the synthetic-only marker and the pristine WMS and accounting revisions in the measurement record. Compare the archived Team Lab `server` and `public` directories to `apps/marketplace/.output` before invoking the driver. Close competing test listeners. A single port conflict stops the preflight. Use the original procedure without the diagnostic flags for a separate control.

The final run shut down MariaDB and Redis and removed its temporary private runtime. The upstream checkouts stayed clean. The isolated applications share an operating-system identity, so the OS separation requirement is still blocked. A future upstream experiment would need an independent identity per role, locks on negative and inserted rows, multiple writers, large batches, deadlock recovery and the unchanged original browser. Omitting the opt-in comparison removes it. No change was applied to the warehouse application's database or source.
