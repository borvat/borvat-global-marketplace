# Evidence against the 35 original scenarios

The [formal plan](../../mission03/06-acceptance.json) retains its original `NOT_RUN` labels. This independent trace describes what the clean local tests at `1774b0b` can establish. The references map to formal scenarios, not to an overall approval score. A product owner, independent reviewers and the relevant external systems still have to accept the full operating model.

| Evidence source | Boundary |
| --- | --- |
| [Shop](evidence/markets.json) and [SSR](evidence/isolated.json) | Synthetic browser-local shopping and roles |
| [API](evidence/logs/service.txt), [UI](evidence/logs/types-unit.txt) and [journal](evidence/logs/journal.txt) | Application and local service assertions |
| [Connected](evidence/connected.json) | Compiled store, SQLite and simulated dependencies |
| [Team lab](evidence/lab.json) | Extracted archive and independent local browser profiles, separate warehouse and payment simulations |
| [Native](evidence/native-cycle.json) and [rendered](evidence/native-compiled.json) | Pinned WMS and ERPNext, disposable databases and accounting entries, simulated payment only |
| [Load](evidence/capacity.json) | One Linux environment with a simulated bank and warehouse |

## Identity, catalogue and charge

| Case | Observed scope | Remaining acceptance evidence |
| --- | --- | --- |
| A01 | Temporary staff login and guest ownership work across browser refresh. | Provider-linked buyer registration, verification, reset, revocation and expiry across devices. |
| A02 | Independent operator and buyer profiles exercise scoped reads, decisions and seller subtotals. | Approved identity map and complete cross-system company access review. |
| A03 | [Invitation and revision](evidence/screens/admission.jpg) survive restart. The same company cannot approve the shop. The first offer has a separate decision. | Verified trader evidence, legal representatives and independent operating review. |
| A04 | Default checkout remains disabled. The isolated runtime owns only a bounded route set. | Independent review of existing database and integration write paths before any legacy transition. |
| A05 | [Buyer tests](evidence/logs/buyer.txt) separate “received” from “paid”. Order creation time is no longer the payment time. | Cross-system consistency with authoritative payment and fulfilment records. |
| A06 | A buyer compares three sellers on an existing master SKU. Each has independent stock, price and approval. Duplicate model identifiers are rejected in the test dossier. | Authoritative item export, identifiers, evidence-based merging and human conflict resolution. |
| A07 | Publication uses a central product dossier and a product-wide recall blocks the affected listings and pending dispatch. Impacted buyers receive an order notice. | Validated safety documentation, responsible parties, notifications, regulator process and real recall operations. |
| A08 | Draft submission, revision, independent publication, suspension and recall are enforced when pricing and before confirmation. | Complete eligibility feeds, actual stock bindings, permanent operating approvals and revalidation. |
| A09 | Separate mode returns 422 for mixed sellers. The server prices, restricts by country, expires quotes at five minutes and preserves other basket lines. The UI requests new consent for changed terms. | Confirm legal seller, delivery allocation, country pricing and production order policy. |
| A10 | Only the test payment path confirms capture. Receipt of an order and a browser return do not establish payment. | Selected PSP’s complete sandbox flow, settlement data and independent acceptance. |
| A11 | One of 100 simultaneous requests holds the simulated last unit. Distinct real native test orders also compete for the last unit. | Distributed end-to-end load with a PSP and the release configuration. |
| A12 | A lost placement response, process restart and page reload recover one order. A lost native acknowledgement is replayed after the journal lease. | Replay with the real provider’s session, capture and refund references. |
| A13 | Controlled expiry releases an unpaid hold. Inconsistent late payment results go to operator review. | Approved recovery or refund strategy, scheduler, alerts and provider confirmation. |
| A14 | Signed synthetic events, replay, ordering and correlation are covered in the service suite. | Provider-specific sandbox lifecycle, reconciliation and documented operational controls. |
| A15 | Local commands persist before dispatch. The native replay exercise checks one effect after process loss. | Approved operational alerts, retention and recovery across an actual multi-instance deployment. |
| A16 | A held unpaid order is released once on cancellation. The mixed-order exercise compensates a failed second reservation. | Provider capture versus cancellation race and compensation after confirmed capture. |

## Fulfilment, money and operations

| Case | Observed scope | Remaining acceptance evidence |
| --- | --- | --- |
| A17 | Separate checkout applies an illustrative fee per seller order. Destination changes require repricing. Four [native delivery cases](evidence/native-compiled.json) verify paid or free standard service and express. | Approved seller and zone tariffs, parcel classes, taxes, address accuracy and carrier evidence. |
| A18 | Native reserve, pick, pack and ship work on disposable sites. A separate laboratory models per-seller delay, failed delivery and redelivery. | Real carrier sandbox label, tracking events, mixed parcels, partial shipments and incident handling. |
| A19 | Timestamped buyer notice survives restart. Acknowledgement and receipt are distinct. The buyer can retain a limited order summary. | Approved withdrawal windows, permanent confirmation medium, exceptions and operating service levels. |
| A20 | One of three units goes to native quarantine with a €20 credit. Simulated disposition and explicit standard-versus-express rules are checked separately. | Multiple returns per portion, statutory deadlines, all applicable tax and fee adjustments and PSP settlement. |
| A21 | The simulator can verify the specific credited amount before the accounting reference is entered. No seller payout exists. | Post-payout dispute, deficit and reserve recovery with genuine provider balances. |
| A22 | [Fee snapshot](evidence/nl-NL-lab-fee.json) and [reversal](evidence/nl-NL-lab-fee-return.json) use integer cents, frozen terms and deterministic allocation. | Approved rates, fee tax treatment, statements, corrections, payable ledger and payout policy. |
| A23 | Local command retry, native invoice identity and linked credit replay are covered. | Accounting outage during live-like traffic, pending queue, alerts, recovery and independent close. |
| A24 | Provider inconsistencies can be assigned, escalated and rechecked. Local ERPNext vouchers balance individually. | PSP fees, chargebacks, settlement batch and independent bank reconciliation before close. |
| A25 | Unknown stock status prevents reservation confirmation and payment. SAM is outside the critical path. | Tested degradation and recovery of all hosted services with operating targets. |
| A26 | Explicit optional browsing history, clear controls and a limited order export. | Identity-verified access, portability, erasure, retention schedule, processors and consent review. |
| A27 | Review requires a purchased line and confirmed receipt. Moderation retains the original, reason and history. | Authentic delivery evidence and operating moderation, transparency and appeal policy. |
| A28 | The change does not add SAM write access to orders or balances. | Separately reviewed company-specific proposals, scoped approvals and traceability. |
| A29 | Independent test roles exercise administrative and seller separation. No production privileges changed. | Current approved role matrix and independent comparison across the release services. |
| A30 | [Order support](evidence/screens/support.jpg) crosses buyer, seller, intervention and appeal. An independent reviewer handles the appeal in the synthetic window. | Real notifications, response deadlines, evidence handling, escalation rota and legal policy. |
| A31 | Invitations use fixed identifiers and declarations. No business documents are collected by this exercise. | Reviewed document intake, privacy, quarantine, review, retention and deletion. |
| A32 | A seventh company can sell the same SKU through the service. An invited shop joins through the lab. The load fixture has 100 shops. | Repeat with a verified business, WMS and Accounting mapping, shipping contract and operator roles. |
| A33 | Burst reads, order placement, simulated capture, SQLite backup and replay measured on one machine. | Availability objectives, multi-node contention, disaster recovery, RTO and RPO agreed and exercised. |
| A34 | The same order joins browser, native reservation, invoice, quarantine and partial credit in the rendered test. Independent accounting checks and a separate multi-shop journey are recorded. | One release candidate linking verified identities, provider, carrier, tax, complete returns and settlement with external evidence. |
| A35 | No tax reporting export is enabled. | Confirm applicability with the operator and tax adviser. Validate reporting calendar, seller exclusions, threshold cases and corrections using approved data. |

## Recommended order of work

1. Establish operator, seller of record, funds flow and launch territories for the four markets. Approve country-specific consent, pricing, return and reporting policies. Resolve the 69 unavailable source files, media licences and the historical release gates.
2. Choose the financial foundation with the same basket and failure cases on each candidate. Require a durable order identity, single inventory writer, stock release, per-seller invoice, partial credit and reconciliation of one interrupted command. Compare upgrade obligations and costs after correctness.
3. Connect a signed-off product master and real identity sandbox to the same application boundaries. Validate company, shop, offer, stock and accounting identifiers with independent staff.
4. Prove provider and carrier sandboxes, bank reconciliation, tax, accessibility, native-language content, backup restoration and incident procedures before any controlled pilot. Keep production checkout disabled until explicit release authorization.
