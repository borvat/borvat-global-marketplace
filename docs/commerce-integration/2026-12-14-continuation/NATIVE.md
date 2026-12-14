# Orders, stock and invoices in the native test

[Execution record](evidence/native.json) · [Marketplace service](evidence/native-cycle.json) · [Compiled application](evidence/native-compiled.json) · [Reproduction](RUNBOOK.md#engineering-replay)

Source `f6655c2ba1a562e123725fe989a6098dc2b84d9d` ran against separate fresh ERPNext test sites. The pinned warehouse revision was `582469d37d4ff3f920e009bdd9cfe9ce5a5fe2f0`. The Accounting revision was `a2ba7f813561147ef6ea61c4cf3dc93e70ce0714`. Their tracked sources remained clean. The test used local reservations, delivery notes, invoices, credits, receipts, stock-ledger entries and general-ledger entries. Payment, refund and carrier messages came from controlled simulations.

## Why the company matters

Order `BVT-TEST-a829fa5b-31b1-4a1c-8fa2-579d73821417` for €80.00 used both test companies. Two sites can generate the same document number. Reconcile by company, business command, product, quantity and native document linkage. An invoice number on its own cannot identify the seller.

A separate mobile purchase `BVT-TEST-0d8307ac-7e52-4c69-bacb-cd627c3c84e9` produced invoice `ACC-SINV-2026-00003` for €60.00 and receipt `ACC-PAY-2026-00003`. Delivery `MAT-DN-2026-00030` reduced stock. The return note `MAT-DN-2026-00031` placed 1 unit in quarantine. Credit `ACC-SINV-2026-00004` and refund entry `ACC-PAY-2026-00004` covered €20.00. The independent read found 6 balanced vouchers. The test never treats quarantine as permission to resell.

[Quote](evidence/screens/native-quote.jpg) · [Reservation](evidence/screens/native-reserved.jpg) · [Shipment](evidence/screens/native-shipment.jpg) · [Partial return](evidence/screens/native-partial-return.jpg) · [Documents](evidence/screens/native-documents.jpg)

## Seven delivery checks

Each row is a separate sale with an item and a shipping decision. The test credits the appropriate charges in the fixture. These prices do not set statutory refund policy.

| Case | Initial total | Credit | Difference | Balanced vouchers |
| --- | ---: | ---: | ---: | ---: |
| BE-standaard | €24.95 | €24.95 | €0.00 | 6 |
| DE-express | €27.95 | €24.95 | €3.00 | 6 |
| FR-standaard | €44.95 | €20.00 | €24.95 | 6 |
| NL-express | €67.95 | €20.00 | €47.95 | 6 |
| BE-light-standaard | €22.95 | €22.95 | €0.00 | 6 |
| DE-regional-express | €29.95 | €26.45 | €3.50 | 6 |
| FR-included-express | €24.95 | €20.00 | €4.95 | 6 |

## Successive returns in Germany

Test order `BVT-TEST-86bf12db-1c75-4c29-be0b-6bee77fb6e63` used invoice `ACC-SINV-2026-00004`. Three independent returns credited €20.00, €20.00, €26.45 against €69.95. The final credit included the basic delivery amount. The optional express upgrade of €3.50 remained. The independent read checked 12 balanced vouchers after restarting the service.

## One invoice for two parcels in Belgium

Test order `BVT-TEST-582d27a6-44e6-4395-9cff-e28ee2008f73` used sales order `SAL-ORD-2026-00004` and invoice `ACC-SINV-2026-00008`. Delivery notes `MAT-DN-2026-00008` and `MAT-DN-2026-00009` contain separate quantities of the same stock items. The invoice and each credit carry the actual delivery note and the associated row identity. A product code alone cannot disambiguate the physical lines. A first implementation stopped on this ambiguity in run 17. The mapping correction is in [fe118fb](https://github.com/borvat/borvat-global-marketplace/commit/fe118fb).

| Round | SKU | Units | Physical returns | Credit | Payment entry | Amount |
| ---: | --- | ---: | --- | --- | --- | ---: |
| 1 | TEST-C1 | 3 | MAT-DN-2026-00010, MAT-DN-2026-00011 | ACC-SINV-2026-00009 | ACC-PAY-2026-00009 | €60.00 |
| 2 | TEST-C2 | 2 | MAT-DN-2026-00012, MAT-DN-2026-00013 | ACC-SINV-2026-00010 | ACC-PAY-2026-00010 | €40.00 |
| 3 | TEST-C1 | 1 | MAT-DN-2026-00014 | ACC-SINV-2026-00011 | ACC-PAY-2026-00011 | €32.95 |

The three credits equal €132.95, including delivery of €12.95 once. Five return records account for six physical units. 15 vouchers balanced. A separate test checks one partial credit on a mixed German purchase.

## Lost responses during accounting

Order `BVT-TEST-df5faf7f-5817-441e-8801-bb24d54085e1` for €24.95 used company `TEST-B`. Availability moved from 18 to 17. The scenario interrupted delivery of the accounting commands before submission and dropped responses after the remote commit. It reopened the local service 5 times. Each overlapping phase submitted 12 local requests. A pending export remained open until a read of the original remote record established its outcome.

The outcome was one invoice `ACC-SINV-2026-00003` and one receipt `ACC-PAY-2026-00003`, with 3 balanced vouchers. The sale is recorded only with evidence for the test receipt. The [service record](evidence/native-cycle.json) includes dispatch counts, reopens, state transitions and the separately observed warehouse balance.

## Limits of this proof

The upstream suite finished 56 checks. BORVAT completed 12 service cases, 13 compiled cases and 7 checks in the rendered mobile path. The counts describe different scopes. Earlier timeouts and incomplete attempts remain in the run ledger. Both temporary processes stopped cleanly and the runner removed the private runtime.

The runner reports OS identity isolation as **BLOCKED**. MariaDB recorded 6 storage diagnostics in this run. 6 carried storage code 123, mapped by the installed header to `HA_ERR_RECORD_CHANGED`. The transaction attribution for this specific run remains open. The earlier transaction-level diagnostic belongs to its own older checkpoint. Rehearse the intended release database and process isolation, investigate each residual conflict and sign off concurrency independently before a pilot.

## Fresh build and exact replay

The figures above describe run 24. Two independent follow-ups used the same clean Git identity, the pinned warehouse and accounting revisions, fresh sites and simulated provider messages. [Build comparison](evidence/build-comparison.json) · [Timing observations](evidence/warehouse-timing.json)

| Run | Application input | Completed calls to the test extension | Last diagnostic UTC | First completed call UTC |
| --- | --- | ---: | --- | --- |
| 24 | Primary build | 397 | 08:02:23 | 08:02:32 |
| 25 | New build in another checkout | 397 | 08:31:23 | 08:31:31 |
| 26 | Exact copy of the primary output | 397 | 08:45:31 | 08:45:39 |

**The two builds have different digests.** Of the 339 output files, 334 were byte-identical at the same path. The differences covered a build date, the order and timestamps of 166 asset entries, one generated handler binding, 74 absolute prefixes for route paths, generated chunk names and their references. The comparison checked the remaining code and metadata. Keep the digest for each generated file. A source revision alone does not identify the artifact.

**The exact repeat used all original bytes.** The third checkout copied the output tree of run 24 without rebuilding it. Paths, Unix file modes, sizes and SHA-256 checksums matched. The verification ran again after shutdown. Each of runs 25 and 26 completed 56 upstream cases, 12 service cases, 13 compiled cases and the seven-check browser flow. These runs strengthen reproducibility for a local test application. They do not change formal acceptance or prove a reproducible clean build.

### Observed diagnostic windows

The timing observer sampled receipt writes and local diagnostic times without changing the application or the database. The observer recorded the receipt immediately before and after each diagnostic at both repeats. Every row below is one bracketed interval with one diagnostic in each repeat. Both suites finished the corresponding case successfully.

| Case | Table | Rebuild UTC | Exact repeat UTC |
| --- | --- | --- | --- |
| O06 | tabBin | 08:30:33.417 | 08:44:42.954 |
| P07 | tabSales Order | 08:30:53.809 | 08:45:01.566 |
| P08 | tabSales Order | 08:31:02.842 | 08:45:10.450 |
| P11 | tabSales Order | 08:31:16.966 | 08:45:23.902 |
| C01 | tabBin | 08:31:22.846 | 08:45:30.526 |
| C02 | tabBin | 08:31:23.762 | 08:45:31.398 |

The largest sampling gaps during the monitored cases were 31.413 ms and 73.136 ms respectively. Intermediate receipt positions missed outside those boundaries were 6 in run 25 and 6 in run 26. The complete upstream report retained the final results for all 56 cases.

These intervals match the case and table pattern of the previous warehouse-only exercise, whose separate record carries the digest in the timing file. That earlier investigation linked six events by connection. It provides no transaction-level linkage for the new observations. The server log measures the end of each application request. It cannot exclude work that started before the first completion. Keep concurrency qualification and OS-level isolation open.
