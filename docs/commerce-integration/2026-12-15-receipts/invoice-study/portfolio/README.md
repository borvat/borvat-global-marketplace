# Thirteen weekly decisions across six outlets

The [fee study](../../INVOICES.md) explains the proposed prices. The optional workbook is for a private planning conversation. Use invented counts only. There are no import, payment or accounting functions. Editing a cell cannot change a BORVAT setting. A seller can check that week's verified originals in the [separate merchant exercise](../../RUNBOOK.md#review-an-invoice-week).

Five labels on the private files select Dutch, German, French, English or Arabic. Each file contains the same four visible sheets and assumptions. Use an ordinary spreadsheet application with automatic recalculation. A PDF or a preview can show the starting example only.

The [separate planning archive](../../evidence/planner-kit.json) contains five workbooks, five PDF examples and a checksum list. From the repository root run `python3 -B docs/commerce-integration/2026-12-15-receipts/verify.py --planner /path/to/BORVAT-13W.zip` to compare the original files before editing a copy.

## Start with the difference between two companies and two shops

1. **Volumes.** On the third sheet, cells B7 to G7 give each outlet its **legal company**. Legal sellers 1 to 6 have separate allowances. Set a shop to 0 for self-managed issuance. Use a single choice for a legal seller across its outlets. Keep this mapping fixed for the 13 weeks. For a change of legal seller, assessment period or mandate split the analysis at a week boundary. A change during a week requires transaction-level review.
2. Enter each successfully issued delegated original once in rows 9 to 21, by local week of issue in Amsterdam. Do not duplicate a document across outlets, failed attempts, downloads or corrections. In rows 25 to 37 enter other *cost-bearing processing events*, such as credit notes. There is no fee or consumption of the allowance on that second grid. Columns B to G accept whole numbers from zero through 100,000 per outlet and week. The two bottom rows of totals show the inputs, including any excluded outlets. Summary and company results exclude code 0.
3. **Costs.** In B6 and B7 on the second sheet enter the assumed processing costs in euros, up to four decimal places from €0 through €5. B8 allocates fixed cost to each distinct participating company for each week, including a zero-issue week. B9 adds a shared cost once per platform week even when no company participates. Both fixed amounts accept cents and range from €0 to €100,000. In B10 enter the first Monday, with a year from 2001 through 2099.
4. **Summary.** In the first week, shop 1 issues six originals and shop 2 issues eight. With separate company numbers the two contribute €0. Change C7 on the third sheet to 1. Together they now issue 14 under one allowance, contributing €0.28. Other outlets are unaffected. Across all 13 example weeks this grouping changes the illustrative total fee from €686.74 to €690.80 and reduces the entered costs by €13 because the example assigns €1 per participating company per week. This exercise cannot justify treating independent companies as one issuer.
5. **Details.** Inspect the two original rows for each relevant week in the fourth sheet. The counts under the prices show how many originals fall in each band. Costs here are attributable to a company. The common platform cost appears only in the summary. Risk 1 means that another original at the two-cent rate would add no positive contribution at the observed document mix. This is a hypothetical high-volume signal even for a week below 1,001 originals. A week with no originals has no ratio.

The input colour is blue. A rejected paste flags the relevant cells, shows an exclamation mark and withholds dynamic totals until corrected. Enter zero explicitly and use a decimal separator appropriate to the local spreadsheet application. Formula protection without a password reduces accidental edits. It is not a security or audit boundary. A manual change to the formulas, copy/paste of untrusted formulas or a spreadsheet application that lacks calculation support invalidates the illustration.

## Arithmetic and limits

- Fee quantity belongs to each company and each Monday–Sunday week. The amount is the sum of the quantities per tier multiplied by integer euro cents. Every week starts at zero.
- Processing cost for one company-week is the sum of both event types at prices in ten-thousandths of a euro, rounded once to cents, half up. Add the company's fixed cents. Add shared cents once only when producing each platform week. Net here means the estimate remaining after these assumptions. VAT, unentered overheads, tax liability, transaction-level corrections or supplier minimums are outside the calculation.
- The 13 rows from 7 September through 6 December 2026 are fictional. Nothing about the identities, affiliations, volumes, rates paid to suppliers, or actual profitability of any business is implied. The workbook is an aggregate exercise. Reconciliation, deduplication, verification of company rights and qualification as an original must precede any operational calculation.

## Rebuild and verify

Use Node.js 24 and Python 3.12. This companion used XlsxWriter 3.2.9 for building and openpyxl 3.1.5 plus the installed headless LibreOffice Calc for review. These are isolated analysis tools. They are outside the marketplace dependencies and release process. The builder requires a fresh destination outside the checkout. The checker only opens newly regenerated trusted workbooks. A supplied file must match its local build exactly. It does not open arbitrary external workbooks.

```sh
MODEL=docs/commerce-integration/2026-12-15-receipts/invoice-study/portfolio
python3 -B "$MODEL/build.py" "$OUT/weeks"
python3 -B "$MODEL/verify.py" "$OUT/weeks"
```

[The builder](build.py) reads the [same fee bands](../../../../../packages/markets/invoice-tiers.mjs) as the merchant interface through a local Node process. Initial cached results come from that implementation. The [independent check](verify.py) reconstructs the six price intervals and expected amounts in integer arithmetic. It strips cached results from formula copies, redirects each group of four sheets to its own test case, recalculates through Calc and reads back the result. It covers every week and company in the five languages, nine additional scenarios and ten invalid inputs. It checks the absence of macro content and external workbook targets in the generated files. It does not certify Microsoft Excel, screen-reader use or every possible spreadsheet program. [Observed results](../../evidence/portfolio.json).
