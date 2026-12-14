# How seller proceeds are estimated

This is the contract of the private six-shop exercise. The owner selected the week of customer receipt, a second-Wednesday payment date and a cross-week return hold. The calendar, cutoff, rounding and exception details below explain how the pilot interprets those decisions. Review the outstanding choices before applying them to real funds.

## From parcel to payment date

| Step | Evidence | Consequence |
| --- | --- | --- |
| The customer orders or pays | Order record and simulated capture | Show preparation work. There is no receipt week. |
| The warehouse picks, ships, invoices or records a receipt of money | Stock and accounting references | Match costs and payments. Those timestamps cannot assign a delivery week. |
| The carrier announces the parcel, misses delivery or leaves it at a collection point | Versioned test parcel events | Show tracking. Keep the parcel in the awaiting amount. |
| The customer receives the parcel at home or collects it | Final handover event | Record the original time of possession. Calculate one week per parcel. |
| Proof arrives later | Received time and a separate reporting time | Keep the actual handover week. Show the reporting time for the merchant to audit. |
| The customer has the goods but accounting is unresolved | Receipt evidence with unmatched references | Preserve the date while excluding unconfirmed proceeds. A contradictory balance requires review. |

The pilot treats timestamps as instants and converts them to **Europe/Amsterdam** for week and deadline arithmetic. A week runs Monday through Sunday. Add ten calendar days to the closing Sunday to get the second Wednesday. A Sunday handover on 6 December 2026 belongs to 16 December. A Monday handover on 7 December belongs to 23 December. An order still at a pickup point has no date.

The late-report fixture stores the handover separately on a validated event version. The report cannot precede handover. The handover cannot predate the preceding event in this model. A replay must match its original evidence. Merchants cannot backdate a shipment through the HTTP interface. Out-of-order carrier delivery and later corrections need a real signed event protocol and an exception route before adoption.

[Clock arithmetic](../../../packages/markets/settlement.mjs) · [Event history](../../../packages/commerce-server/test-shipments.mjs) · [Seller reconciliation](../../../packages/commerce-server/seller-settlement.mjs) · [Receipt trace](../../../apps/marketplace/src/components/commercial/operations/merchant/receipt-trace.tsx)

## Amounts and partial delivery

The service reads the complete history available for the approved shop. It uses the seller and legal company from that history. It verifies one seller per order in this profile. A total across independent companies never funds an individual return.

1. Count invoiced packs and the exact customer-received quantities. A pack of two and two single offers have different identities. Frozen unit prices are in integer EUR cents.
2. Allocate each line's illustrative commission by cumulative rounding. Each parcel gets the difference between the rounded cumulative share after and before its units. This closes to the frozen line fee even when the division leaves a cent.
3. Attach freight once, to the last received parcel. If a parcel is still outstanding, keep the shipping amount with the outstanding goods. Arrival order can differ from dispatch order.
4. Reconcile invoice, payment and refund evidence against the exact seller and company. Exclude a fully refunded order never received by the customer. A partial credit and incomplete handover do not identify which parcel earned the amount. Block that forecast for review.
5. Apply observed prior transfers, active reserves and confirmed credits, less fee reversals, to the oldest earnings first. A shortfall is carried as a positive uncovered amount. The view never proposes a negative transfer.

For a matched shop the integer identity is

```text
received gross − illustrative fees − prior transfers − active holds
− confirmed credits + reversed fees
    = due through the next Wednesday + later proceeds − uncovered amount
```

A Wednesday in the view is a scheduled date. A previously due amount still outstanding can appear in the next window. The original due date remains in the details. Payment observations are supplied separately to the demonstration. No bank action, persistent payout balance, cron job or actual money movement is created. The older order-date sales report remains a separately named historical analysis.

## Return holds

A new ticket may relate to any earlier order of the same shop, including an already paid one. Reserve the gross amount immediately against the remaining proceeds. A withdrawal and a later parcel notice can concern overlapping units. They share the original start time for those units. An additional unit can start a different clock. Previous completed rounds retain their own quantities and credits.

| Current fact | Treatment at the 20-day boundary |
| --- | --- |
| Open, no return evidence and no dispute or review | Release the reservation at the local anniversary. No second earning is posted. |
| Carrier hand-in, confirmed return or warehouse receipt without a prior notice | Retain the reservation while credit and refund evidence are pending. |
| Active dispute or appeal | Keep the disputed amount reserved. Unrelated earned proceeds stay visible when the statement is consistent. |
| Inconsistent evidence or unresolved review | Suppress an authoritative amount until the conflict is resolved. |
| Credit, provider refund and accounting refund agree | Replace the hold with the confirmed debit. Reverse the appropriate fee share once. |
| Order never received, fully credited before collection | No earnings and no duplicate debit. |

The 20-day deadline uses **calendar days since the ticket first opened**. The local hour is preserved when the offset changes. At a repeated hour the later instance wins. A skipped spring hour advances by the gap. Test case 10 December at noon reaches the deadline on 30 December at noon. This is a merchant reserve policy. It does not impose a consumer return deadline or define statutory withdrawal rights.

The connected display refreshes while in use and when returning to the tab. The deadline is evaluated against the current server facts on each read. A listing or calculator refresh cannot dispatch a transfer. Completing a return or finding new evidence after a release needs a reconciliation process with the payment provider before live use.

[Calculation tests](../../../tests/commerce-server/settlement.test.mjs) · [Service cases](../../../tests/commerce-server/seller-settlement.test.mjs) · [Return scans](../../../packages/commerce-server/test-return-scans.mjs) · [Independent replay](evidence/settlement.json)

## Same example from three angles

| Shop A | Original source | Included before the current payment |
| --- | ---: | ---: |
| Older order received on 21 November | €50.00 | €50.00 |
| Earlier transfer observed on 2 December | €50.00 | −€50.00 |
| 20 × €5 received in the week ending 6 December | €100.00 | €100.00 |
| Ticket opened 10 December on the older order | €50.00 | −€50.00 |
| New order paid, still awaiting receipt | €10.00 | €0.00 |
| **Expected Wednesday 16 December** | | **€50.00** |

- If five of the twenty receipts move to Monday, the 16 December amount becomes €25.00. The other €25.00 belongs to the 23 December window.
- If the additional €10.00 is collected by the customer on 14 December, it belongs to Wednesday 30 December. It has no effect on 16 December.
- If no return arrives, the €50.00 hold expires on 30 December at noon. A previous payment remains paid. Whether a bank cutoff permits same-day transfer remains open.

The [four-Wednesday comparison](CASHFLOW.md) also tests tickets that exceed the available amount and tickets that arrive only after the full €100 was paid. Its prior order is larger so that a €125 ticket remains possible.

The [native accounting example](NATIVE.md) uses different amounts to test a fee and two distinct invoice routes. The two examples answer different questions.

## Reproduce the example statements

After installing the locked marketplace dependencies, use Node.js 24 in the repository root.

```sh
node --import ./scripts/foundation/no-external-network.mjs --import ./apps/marketplace/node_modules/tsx/dist/loader.mjs docs/commerce-integration/2026-12-14-merchants/replay.mjs
```

The [replay](replay.mjs) compares all seven archived examples with the real seller exporter. Each CSV uses whole euro cents. The independent [Python check](verify.py) computes the week and amount from individual rows. An empty receipt date represents a pending handover. A Wednesday printed for the shop is a settlement window and does not give an uncollected parcel a due date.

## Boundaries for live adoption

- The six-shop profile and local carrier are test fixtures. Production needs reliable proof of physical receipt, collection, failed deliveries, delayed reports, corrections and responsibility for exceptions.
- Decide approval, segregation of money, statement finality, reserve shortfalls, bank cutoffs and holidays with the licensed provider and finance team. An automatic return release changes a projection only.
- Agree the shipping allocation, commission taxes, per-category rates, accounting identities and treatment of late or partially returned goods. The fixture's fee rates and local deadlines are not country-specific legal advice.
- The service reads up to 2,000 orders per shop and 50 shops in the operator view. An overflow produces an incomplete or unavailable warning instead of a partial financial total. Before growing past the pilot, reconcile an incremental read model to immutable order and provider records with replay, cutoffs and independent balance checks.
- Inventory belongs to an identified company. A shared physical location confers no cross-company stock rights. A shared barcode identifies an item. Seller, price, ownership and inventory source require separate references.
