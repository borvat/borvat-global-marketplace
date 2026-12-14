# What happens when a return opens after Wednesday?

The [seller example](SETTLEMENT.md) answers the first payout question. This finance exercise follows the **next four Wednesdays**. It checks whether releasing an unused reserve could accidentally pay the seller twice.

The private file `BORVAT-Finance.html` opens in Dutch. The language selector offers German, French, English and Arabic. `BORVAT-Finance-AR.html` opens the same exercise with Arabic selected. These are separate internal review files. They do not read or change the team lab, the spreadsheet or a real account. All examples use fictional companies and amounts.

## Two companies

- A customer receives an older €150 order from company A on 21 November and the shop is paid on 2 December. The larger historical sale lets the reviewer try a return above the €100 available this time. A ticket anywhere from €0 to €150 relates to that older order.
- Company A's next twenty €5 orders are placed on 23 November. The customer takes possession at 23:59:30 on Sunday 6 December, at 00:01 on Monday 7 December, or has yet to collect a parcel. A carrier report at 00:01 on Monday preserves a Sunday receipt. All times use Europe/Amsterdam.
- Company B has a separate €80 delivered on Monday 7 December. Its earnings remain €80 on 23 December in every comparison. The examples have no commission or freight.
- A ticket opens at noon on 10 or 17 December. For a confirmed refund, carrier hand-in or a dispute, the selected outcome is already known by the first Wednesday after the request. The example holds that state fixed. Only a request with no evidence of return expires at noon on 30 December or 6 January.

Each row below follows the same opening state. At 13:00 on each Wednesday the exercise reads [the marketplace calculation](../../../packages/markets/settlement.mjs). A positive result becomes a simulated prior payment at 14:00 for the next reading. That timing is an illustration. A bank may apply another cutoff. No payment order is generated.

## Check the amounts

| Company A, no further evidence unless stated | 16 Dec | 23 Dec | 30 Dec | 6 Jan | What changes |
| --- | ---: | ---: | ---: | ---: | --- |
| Sunday, €50 ticket on 10 Dec | €50 | €0 | €50 | €0 | €50 was never paid. It becomes available on release. |
| 15 Sunday, 5 Monday, €50 ticket on 10 Dec | €25 | €25 | €50 | €0 | The €75 first group covers the ticket. |
| Monday, €50 ticket on 10 Dec | €0 | €50 | €50 | €0 | All €100 belong to the following week. |
| Uncollected, €50 ticket on 10 Dec | €0 | €0 | €0 | €0 | No receipt means no earnings. The €50 shortfall clears on 30 Dec. |
| Sunday, €50 ticket on 17 Dec | €100 | €0 | €0 | €0 | €50 is uncovered after payment. Release clears the shortfall on 6 Jan. |
| Sunday, €50 ticket on 17 Dec, confirmed refund | €100 | €0 | €0 | €0 | The same company has €50 to reconcile. The other company keeps its payout. |
| Sunday, €125 ticket on 10 Dec | €0 | €0 | €100 | €0 | Release clears €25 uncovered and makes €100 available once. |
| Sunday, €50 ticket on 10 Dec, in transit | €50 | €0 | €0 | €0 | The amount stays protected after day 20. |

**A release removes an outstanding reservation.** The amount available for transfer depends on how much has already been paid. In the fifth row, crediting another €50 at expiry would overpay the shop.

## Verification

The [internal file record](evidence/wednesdays.json) identifies both calculators and the four-page Arabic and Dutch printouts. For each print case the four amounts are the current payout, earlier payments in the four-week window, the open reserve and the uncovered amount in cents. When these optional files are next to the merchant exercise, [the offline verifier](verify.py) checks their sizes and hashes. They are separate from the seller distribution.

The [browser replay](check-wednesdays.mjs) checks that the file contains the marketplace calculation byte for byte. It compares each selected Wednesday against a separate calculation of cumulative eligible receipts, prior payments, final debits, active holds and the outstanding shortfall. It checks the second company's payment independently.

An early Firefox run timed out on the reset control. On a complete pass through the layout checks, the language selection field was two pixels short of the test's allowance for its longest label, padding and native arrow. The worksheet now reserves a minimum width for that field. This CSS change left the embedded settlement calculation and the test unchanged. All browsers reran against the revised file.

The grid covers four receipt patterns, two ticket dates, four outcomes and 31 amounts in €5 increments. Each browser processes 992 combinations and 3,968 Wednesday observations. The comparison is deliberately limited to these two companies and the displayed four-week exercise. The [ordinary settlement replay](evidence/settlement.json) covers the longer calendar and additional parcel combinations.

[Chromium](evidence/wednesdays-chromium.json) · [Firefox](evidence/wednesdays-firefox.json) · [WebKit](evidence/wednesdays-webkit.json)

Use the browser settings from the [runbook](RUNBOOK.md#engineering-replay) with the supplied original file. When using Chromium include `AXE_MODULE`. Run one browser at a time from the repository root.

```sh
node --import ./scripts/foundation/no-external-network.mjs \
  docs/commerce-integration/2026-12-14-merchants/check-wednesdays.mjs "$FINANCE_HTML"
```

For live operation, agree the bank cutoff, business-day convention, proof requirements, scope of deductions and handling of a persistent shortfall with the licensed provider, legal sellers and finance team. The timer concerns the seller reserve. It does not set the buyer's legal rights.
