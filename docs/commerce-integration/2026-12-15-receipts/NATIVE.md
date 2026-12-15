# Two accounting sites and the warehouse browser

**Result on 15 December 2026** · [Run identities and measurements](evidence/native.json) · [Case list](evidence/native-cases.json) · [V2 packaged server](evidence/package-v5.json)

## Scope of the two companies

Each attempt creates two independent synthetic ERPNext sites. Stock, reservations, delivery notes, invoices, credits, payment entries and the stock and general ledger readbacks run through the local native applications. Events from the carrier, bank, service fees and merchant transfers are test inputs. A successful ledger check cannot confer authority to issue or move money.

The [merchant exercise](../../../scripts/commerce-integration/native-merchant.mjs) uses the marketplace service against both sites. It runs separately from [the compiled shop and browser](../../../scripts/commerce-integration/compiled-native-http.mjs). These two checks complement each other. Neither is evidence of a complete external carrier and seller integration.

| Observation in the signed run at `7fa84c6` | Confirmed effect |
| --- | --- |
| The two orders were invoiced and matched to test payment before physical receipt | Proceeds for the unreceived units stayed out of the forecast. Leaving the parcel at a pickup point earned nothing. |
| A home handover occurred at 23:59:30 on Sunday 6 December in Amsterdam. The report arrived at 00:01 on Monday. | A difference of 90 seconds across the cutoff. The legal company on site A retained 16 December. |
| A different customer collected at 00:01 on Monday 7 December. | Site B used 23 December. Both sites used their own synthetic signing key. |
| Site A had an older €20 transfer and a new €100 sale. The €20 return was credited to the original delegated issuer after an issuer switch. | One unit in quarantine, €120 matched minus €20 previously paid and €20 credited leaves €80. |
| Site B used its own seller issuer. Two units at €20 and a fixture fee of €4 gave €36. | €16 observed while €20 was held. On expiry with no proof the remaining €20 was released once. |
| Separate compiled browser order | A €60 invoice and €20 credit, two net units out, one unit in quarantine, six balanced vouchers. |

## Why the warehouse case stalled

The earlier [native review](../2026-12-14-merchants/NATIVE.md) left a ten-second browser failure open. We preserved both upstream checkouts and all deadlines. Under the original profile, the warehouse UI passed 14 scenarios and then missed the visible closed remainder after reload. A separate read-only instrumentation run reproduced this. Both bootstrap processes exited 2 with status `BLOCKED`. Each retained 55 passes and the B01 failure in its case file. Neither run showed a browser JavaScript error.

The [probe](../../../integrations/native-test/borvat_native_test/read_probe.py) records start and finish independently, command class, monotonic time, number of returned orders, HTTP status and the difference between MariaDB session `Questions` counters. The two counter operations add latency, and are excluded from the command count. A missing finish is retained. A connection change invalidates the question difference. The [summarizer](../../../scripts/commerce-integration/summarize-native-reads.py) uses nearest ranks over completed commands. The measured interval is the Frappe request hook window. Browser painting, TLS and human decision time are outside it.

| Trial | B01 scenarios completed | Full order snapshots | Median | 95th percentile | Outstanding |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 · original control | 14 | Unmeasured | — | — | — |
| 2 · probe only | 14 | 92 | 2,152 ms | 5,717 ms | 1 |
| 3 · index during B01 | 20 | 134 | 585 ms | 1,086 ms | 0 |
| 4 · signed merchant exercise and fresh packaged shop | 20 | 134 | 610 ms | 1,121 ms | 0 |
| 5 · same package, later competing reservation test | 20 | 133 | 640 ms | 1,192 ms | 0 |
| 6 · same package, later stale pick test too | 20 | 134 | 788 ms | 1,709 ms | 0 |
| 7 · contact isolation and private referrals | 20 | 133 | 821 ms | 1,824 ms | 0 |
| 8 · weekly issue-time estimate | 20 | 134 | 820 ms | 2,043 ms | 0 |
| 9 · per-document review and export | 20 | 133 | 755 ms | 1,677 ms | 0 |
| 10 · private V2 package, **installer timed out** | 20 | 132 | 956 ms | 1,919 ms | 0 |
| 11 · same V2 package without the other browser suites | 20 | 132 | 836 ms | 2,070 ms | 0 |

Trials 1–3 used the same older shop bundle. Trial 4 loaded the 340 compiled files from the new archive, including its normalized server manifest. All four used the system Chromium binary. The fresh runs differ in duration, cache state and the number of orders reached. Compare the same size too. At **55 returned orders** each measured run had 15 observations. Medians were 3,108 ms, 586 ms and 605 ms in trials 2, 3 and 4 respectively.

In trial 2, completed order snapshots accounted for 157,336 of 169,258 counted questions. In trial 4 they still accounted for 231,008 of 245,813 across a longer completed journey. Of 344 observed commands in trial 4, 343 returned 200 and one returned 417. The browser suite deliberately exercises a rejected pick on a cancelled order and checks that no state changed. The probe does not retain payloads to identify a specific rejection. The time improvement does not remove repeated work per order or establish a production latency target.

## The temporary index

The pinned accounting application checks shipment history against order IDs extracted from JSON command results. During an isolated socket-only exploratory trial, a lookup over 650 synthetic rows used a full scan under two case-insensitive collations and used indexed access when the expression and binary collation matched. Thirteen lookups took 207 ms before, 6 ms with the prefixed virtual text column and 219 ms after removal. These are small, single-run measurements, with no sizing claim. See [MariaDB's optimizer documentation](https://mariadb.com/docs/server/ha-and-performance/optimization-and-tuning/query-optimizations/virtual-column-support-in-the-optimizer) reviewed on 15 December and the [exploratory record](evidence/lookup.json).

[The opt-in exercise](../../../integrations/native-test/borvat_native_test/read_index.py) checks for the exact marked bench, private parent, test site A, host, port, database name, installed test profile and MariaDB 11.8.9. It adds a virtual `LONGTEXT` column in `utf8mb4_bin` and a 140-character prefix index over the existing expression. The application still performs the original equality check and locking read. `EXPLAIN` moved from `ALL` to `ref` and back to `ALL`. A digest over every original column and row was unchanged across each individual DDL operation. For trial 4 this covered 368 rows at installation and 710 at removal, with new business rows created between the two comparisons. Index removal runs in `finally`. MariaDB DDL commits implicitly. Reversal uses explicit removal and the entire test site is later discarded.

**Decision.** Retain only as an explicit diagnostic. Preserve the failing unindexed control. Ask the database owner to evaluate criteria for a maintained key or a bounded order history read, check lock coverage under concurrent inserts, index build and write overhead, disk and migration recovery, query counts at higher volumes and independent UI repetitions. No change was made to the upstream WMS or Accounting sources, baseline schema or default application profile.

## A separate transaction check after the browser

Trial 5 at `fdb3870` reused the new package. It changed only diagnostic and test code relative to trial 4. All 56 original checks passed again. The 133 completed snapshots had a median of 640 ms and 95th percentile of 1,192 ms. The median for 15 snapshots returning 55 orders was 614 ms. After the measured interval closed and the index was removed, [a separate check](../../../integrations/native-test/borvat_native_test/stock_retry.py) used the one restored test component on site A.

Two sessions used one synthetic actor with distinct request IDs. One held an old repeatable-read view. A second reserved the last unit through the original HTTP writer, then retried that request. The first still saw the original availability and attempted a conflicting order. This time a matching MariaDB 123 message for the same connection and Bin was recorded along with Frappe's after-rollback callback carrying server error 1020. The stale order was rejected for stock. The winning cancellation was also replayed.

| Moment | Physical | Active orders | Active reservations | Ledger movements | Stock value | Committed exercise commands |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Before | 1 | 0 | 0 | 1 | €10 | 0 |
| After the competing attempts | 1 | 1 | 1 | 1 | €10 | 1 |
| After cancellation and retry | 1 | 0 | 0 | 1 | €10 | 2 |

This result is independent of the original C01 and C02 tests, which use different actors. The readback checked the exact winning order, its reservation, stock and command rows. Only the aggregate numbers leave the fixture. The extra exercise has its own result, excluded from the count of 56.

Trial 6 at `715ef6d` repeated the original 56 checks and the extra reservation check. It then exercised a stale attempt to pick the cancelled order. This time the trace recorded both a Bin conflict on the first attempt and a Sales Order conflict on the stale pick. Both showed exactly one 123 diagnostic for their respective connection and a rollback code of 1020. No pick list item was created. Reservation and cancellation replays returned identical results and the final row above was unchanged. For 15 snapshots returning 55 orders the median in this run was 972 ms. The two transaction exercises occurred after the measured browser window and after verified removal of the temporary index.

**Remaining uncertainty.** Each of the first four runs had three Bin and three Sales Order handler 123 diagnostics earlier in the upstream suite. The fifth had those plus the controlled Bin observation. The sixth added one controlled observation of each kind. Frappe 16.52.0 maps MariaDB's `ER.CHECKREAD` (1020) and `ER.LOCK_DEADLOCK` (1213) to `QueryDeadlockError`. The pinned Accounting `native_lab/api.py` retries that exception after rollback, up to three attempts. The first six HTTP logs contain 11 retry markers per run. The two new controlled observations support a specific explanation for their own transactions. The original six diagnostics are still unattributed individually. Review native transaction traces under realistic load before adopting a permanent database change.

## Private conversations and invoice attribution

The [next packaged server](evidence/package-v2.json) at `82aae33` added the new buyer and staff views to the compiled profile. Trial 7 still passed the local ledger and warehouse cases. The native browser checks a narrow sale and return. The [separate marketplace checks](evidence/browser.json) exercise the role-specific conversation, hidden contact fields, accounting choices and lost replies.

The [weekly estimate](evidence/package-v3.json) at `a80f795` in trial 8 uses observed submission times on the synthetic ERPNext sites. The [line review](evidence/package-v4.json) at `605bfdb` in trial 9 also matched both delegated original references individually. The seller-managed original and subsequent credit added nothing to the delegated total. Each run used a fresh database and the same three diagnostic flags. For 15 snapshots of 55 orders, the medians in trials 7, 8 and 9 were 799, 720 and 847 ms. None of these runs had 1,001 native originals. The [separate 1,001-original test](evidence/volume.json) uses the local simulation.

**Trial 10 must remain blocked.** The V2 handout includes the [server at `5d02d53`](evidence/package-v5.json). During trial 10, browser and build checks on another checkout overlapped the native installation. The case file recorded all 56 successes including the 20 B01 scenarios. Both additional transaction checks wrote their results and index removal was recorded. The unchanged parent deadline of 900 seconds for the installer then expired. The overall process ended after 914.54 seconds with exit 2, `status=BLOCKED`, `fresh_install_succeeded=false` and no final native summary. Ten HTTP retry markers were present. Median snapshot duration at 55 orders was 962 ms. Neither the stored case results nor the shutdown receipts resolve this failure. Load is one possible explanation.

**Trial 11 completed in 729.60 seconds.** We repeated the run on the identical clean source and server after the other browser suites finished. All three diagnostic flags, the 900-second installer timeout and browser assertions stayed unchanged. The process exited 0 with a fresh two-site installation, 56 upstream passes, no failed or blocked upstream case, 12 marketplace service cases, 13 compiled cases and seven marketplace browser checks. These are separate records and can overlap. The signed exercise reconciled two delegated originals with their observed submission times and zero on the seller-managed side. Both companies remained within the free band.

The measured browser window completed 132 order snapshots. Median duration at 55 returned orders was 691 ms across 15 observations. The upper tail across all sizes was slower than trial 10 despite faster overall completion. The temporary index was removed with 708 rows verified, both extra rollback exercises passed and 11 HTTP retry markers were present. This repetition shows that the instrumented exercise can finish in budget. It does not isolate a cause for the previous timeout or resolve the unindexed baseline.

All attempts report operating-system identity isolation as **BLOCKED** and `phase_complete=false`. Both upstream working trees were clean and unchanged, the fresh private runtimes were removed, and the reported database and Redis processes shut down. A preflight before trial 5 encountered TCP `TIME_WAIT` after trial 4 and started no services. The same port check passed after the prior connections cleared. [Reproduction and rollback](RUNBOOK.md).
