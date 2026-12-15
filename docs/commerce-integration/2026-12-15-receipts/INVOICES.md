# A weekly quote the merchant can check

**Decision for the private pilot · 15 December 2026** · [Run the examples](RUNBOOK.md) · [Evidence](REPORT.md) · [Trade-offs](../../engineering/INNOVATION.md)

A seller who uses their own accounting pays nothing for this service. A seller who elects BORVAT as a delegated issuer can preview the additional fee for **one more original**, see exactly which originals were counted and open the matching order. In this pilot, both routes are simulations. The issuer remains the legal seller or a provider acting on that seller's behalf. Nothing in this study takes effect as a tariff, creates a new tax invoice or changes a balance.

## What the owner supplied and how the pilot interprets it

The owner proposed ten free originals per week and five declining prices, only on original issuance. The example uses upper limits measured on the **total** number of originals, including the ten free ones. The first paid interval therefore contains 15 originals. Each price applies to its own interval. One legal merchant receives one allowance for each Monday–Sunday week in Europe/Amsterdam. These are engineering choices for a test. Treat the quoted amounts as EUR before any applicable VAT on the service. No rate of VAT or exemption is assumed.

| Original in the week | Increment | Count at a full band | Total at its upper bound |
| --- | ---: | ---: | ---: |
| 1–10 | Free | 10 | €0.00 |
| 11–25 | €0.07 | 15 | €1.05 |
| 26–125 | €0.05 | 100 | €6.05 |
| 126–250 | €0.04 | 125 | €11.05 |
| 251–1,000 | €0.03 | 750 | €33.55 |
| 1,001 onwards | €0.02 | Open | €33.57 at 1,001 |

- A week with 20 originals costs **€0.70**. At 120 originals the example is 15 × €0.07 + 95 × €0.05 = **€5.80**.
- A seller going from 125 to 126 originals moves from **€6.05 to €6.09**. Repricing all paid originals at the last price would instead move from €5.75 to €4.64. At 1,000 and 1,001 the repriced alternative falls from €29.70 to €19.82. Such a drop rewards manufacturing an extra document. The proposed calculation is monotone.
- Ten originals in each of four weeks cost **€0**. Forty in a single week cost **€1.80**. A monthly average can give the wrong revenue forecast. There is no carry-over.
- With 6 and 8 originals under **one** legal seller the combined example is **€0.28**. For two independent companies the total is **€0**. A shared warehouse does not create one issuer. The connected pilot admits one seller account per company. [The separate study](invoice-study/observations.mjs) tests two outlets per company. A live multi-outlet register, access rules, identity checks and invoice sequences would need a separate design.

The [single fee function](../../../packages/markets/invoice-tiers.mjs) uses integer cents and accepts a quantity from zero through one million. This arithmetic ceiling gives no assurance of service capacity. The current connected register retains a separate 2,000-portion guard. There is no minimum fee, subscription or price paid by a buyer in this exercise.

## What counts

1. The merchant chooses an issuer for future orders with explicit acknowledgement. Each accepted order portion freezes company, seller, route and version. An older document and its credits keep the original issuer if the setting changes. An agreement with legal effect is outside this pilot.
2. Count a successfully submitted, distinct **delegated original** once. The seller's own ERP, a draft, preview, unsuccessful attempt, copy, download, re-send, payment, refund and credit note contribute zero. They do not consume the ten. A correction cannot earn another fee. Corrective replacement originals and cancellations outside this pilot need a stable chain to the original before admission. A return does not erase the fact that the original was issued.
3. Group by verified **issue instant**. On 6 December 2026, 22:59:59 UTC is Sunday in Amsterdam. One second later is Monday 7 December. Recovery after a lost response keeps the original instant. Customer possession independently determines the settlement week. A purchase, a shipment and a weekly service observation have no authority to move the customer's receipt date.
4. The [seller-only register](../../../packages/commerce-server/test-invoicing.mjs) checks the source choice, accepted portion, command identity and payload, original result, applied reference and matching audit. No browser-supplied count, seller filter or clock can choose the total. Evidence that is absent or conflicting puts the estimate on hold or rejects the unsafe register. A readable document is preserved where its identity remains trustworthy. No values are inferred from the created date.
5. The [independent review](../../../packages/markets/invoice-usage.mjs) rebuilds the weeks and amounts from the verified register, ordering by issue time and then reference for exact ties. The aggregate contains no document IDs. The issue time used for this check is attached only to original rows in the authenticated seller's register after the full set passes. This is a read-time explanation. Once a future bill is final, a late arrival would require explicit adjustment records and a separate cut-off rule.
6. In the [merchant screen](../../../apps/marketplace/src/components/commercial/operations/merchant/invoice-pricing.tsx), the most recent non-empty week opens first with the actual dates displayed. Select a different week, inspect the tiers or try another volume without affecting the register. Show only originals with a charge, search an invoice number or open an order. Clear both filters to download the whole selected week. Every row is marked `BORVAT_TEST` and includes the dates, ordinal, controlled invoice reference, preview in integer EUR cents and currency. No order key, buyer details, customer invoice value or credit reference is exported. An unsafe reference disables export. Downloading the file makes a local copy. Keep the file private.

## How to decide whether it pays

The [offline worksheet](invoice-study) starts with invented values, freely adjustable. Use local, aggregate counts. No external service, customer record or saved inputs are needed. The worksheet can be printed. Its four-week comparison sums only the suggested service fees.

| Example for one week | Result |
| --- | ---: |
| 120 delegated originals | €5.80 |
| 12 cost-bearing credit notes | €0.00 extra charged to seller |
| 132 processed records × €0.0100 | €1.32 |
| Allocated weekly fixed cost | €1.00 |
| Remaining after entered costs | **€3.48** |
| Maximum average processing cost at this volume, conservatively rounded down | **€0.0363 per record** |

The per-document input is in ten-thousandths of a euro. Sum all processing costs, round once to cents and add the fixed share. Only the entered costs are covered. This is a contribution estimate, with no claim about profit or provider prices. For different costs by document type, enter a weighted average. Do not double-count fixed licence costs. Include storage, identity and transport checks, exceptions, support, failed attempts, retention, engineering operations and paid minimums when obtaining actual costs.

**The last tier deserves a separate test.** Once volume exceeds 1,000, the next original produces two cents. With a steady ten extra records per hundred originals, the variable cost per original is 1.1 times the average processing cost. At €0.0182 per record that is €0.02002. More volume then reduces the contribution even if the existing week looks profitable. The worksheet warns at or above the two-cent limit without rounding away a small loss. The first ten also impose a cost on BORVAT even if the seller pays nothing.

Before any activation, fit the model to approved, anonymised weekly cohorts per company, obtain written processor and archive terms and reconcile every service line. Test low, medium, peak and high-return weeks. If steady high-volume use fails to cover incremental costs, renegotiate the provider rate or bring back a revised final band for an owner decision. Keep credits and downloads free. A real bill would require separately approved terms, informed merchant consent, audit, dispute and adjustment controls. Do not silently deduct the estimate from a Wednesday transfer.

## Compare a warehouse's six outlets

The [optional 13-week workbook](invoice-study/portfolio) is separate from the V2 handout. Its five localized versions use the same pricing function. Company codes group stores, never warehouse access or inventory location. Selecting self-managed issuance excludes that outlet. There are separate costs for originals and credit processing, per-company fixed costs and a shared weekly amount. The fourth tab exposes all six companies by week. No order-level information belongs in this workbook.

| Fictional case | Estimated fee | Entered cost | Remaining |
| --- | ---: | ---: | ---: |
| Six distinct legal companies, 19,125 originals and 1,915 other processing events in 13 weeks | €686.74 | €288.40 | €398.34 |
| Same counts, first two outlets of a single legal company, five legal companies in total | €690.80 | €275.40 | €415.40 |
| All self-managed, shared platform cost of €0.75 each week | €0.00 | €9.75 | −€9.75 |

The first two cases assume one cent per event of either kind, €1 per enrolled company-week and no common cost. Merging the first two fictitious outlets reduces free originals from 708 to 650. The change is €4.06 on the fee and €13 on allocated costs. This illustrates why a reliable legal identity matters. A common building does not authorise the platform to combine different entities.

The [recalculation](evidence/portfolio.json) checks 1,294 formulas and 167 editable inputs per file. It compares all 78 company-weeks to an independent reference in each language, then exercises nine additional cases and ten invalid input cases. At the example ratio of 120 originals and 12 extra documents, a unit cost of €0.0181 left all 78 examples below the incremental two-cent threshold. At €0.0182, every example reached the warning condition, even with a positive overall balance. These counts describe controlled examples only. Merchant pricing, provider prices and tax treatment have not been activated.

## Regulatory boundaries by market

Public sources reviewed 15 December 2026. These guide the acceptance checklist and cannot determine the tax treatment of a particular merchant or sale. A commercial invoice to the buyer, an invoice for BORVAT services to the merchant and a settlement statement serve different functions. Neither the trial CSV nor its on-screen amount satisfies the first two functions.

| Applicable area | What the authority describes | Before admitting real documents |
| --- | --- | --- |
| [European Commission · VAT invoicing](https://taxation-customs.ec.europa.eu/taxation/vat/vat-businesses/invoicing_en) | Issuance can be outsourced in certain circumstances. Most B2B and certain B2C transactions require invoices. National rules can differ. | Map the legal supplier, transaction, mandate, invoice requirement, tax jurisdiction, unique number series, corrections and source evidence. Do not equate every order with a compulsory invoice. |
| [Netherlands · Business.gov.nl](https://business.gov.nl/regulations/invoice-requirements/) | Lists the required invoice details and identifies specific cases for private individuals. | Confirm domestic, cross-border and applicable special rules per transaction. Keep each legal issuer's own sequence. |
| [Belgium · eInvoice](https://einvoice.belgium.be/en) | From 1 January 2026 structured invoices apply to in-scope domestic transactions between Belgian VAT-liable businesses. | Check scope, exemptions, structured formats, delivery channels and receipt evidence separately for service fees and buyer documents. |
| [Germany · Bundesfinanzministerium](https://www.bundesfinanzministerium.de/Content/DE/FAQ/e-rechnung.html) | The domestic e-invoicing rules address B2B. End-consumer transactions are excluded from those particular requirements. Transitional provisions apply. | Verify recipient, business status, effective date and permitted format. A PDF alone cannot be assumed sufficient. |
| [France · DGFiP](https://www.impots.gouv.fr/professionnel/je-passe-la-facturation-electronique) | The reform covering electronic invoices and reporting began on 1 September 2026. | Verify dates by company size, domestic and cross-border reporting obligations, transaction type and approved platform. Do not infer universal issuance from the start date. |

Verify tax, consumer and contract rules with the qualified parties for the actual companies before changing terms. Obtain separate authority to issue, charge or transmit data. No external merchant account, contract, provider credential or production document was used for this study.

## Reproducible checks

- [Integer tier tests](../../../tests/commerce-server/invoice-pricing.test.mjs), [route and evidence checks](../../../tests/commerce-server/test-invoicing.test.mjs), [line and export checks](../../../tests/commerce-server/invoice-register.test.mjs) and [full 1,001-original path](../../../scripts/commerce-integration/invoice-volume.mjs).
- [Standalone arithmetic and company grouping](invoice-study/model.test.mjs) and [offline browser exercise](invoice-study/browser.mjs). Both HTML entry files embed the same local tier module. A script digest, inline licensed fonts and blocked network keep this exercise local.
- [Native exercise](NATIVE.md). The two disposable sites record observed submission times on their own wall clock. Those times are checked separately from synthetic payment, order and receipt dates. A timestamp outside the fixture timeline holds the estimate for review. A real integration must use authoritative fiscal issuance evidence.
- [Public source register](evidence/sources.json), [private execution guide](RUNBOOK.md) and [merchant flow](../../../scripts/commerce-integration/invoice-pricing-browser.mjs).
