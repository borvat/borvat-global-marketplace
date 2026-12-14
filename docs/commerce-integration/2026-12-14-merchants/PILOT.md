# Can a merchant finish without help?

Use the [six-shop lab](RUNBOOK.md#work-through-a-day-with-six-shops) with fictional products and a new run for each participant. Ask someone who actually handles daily orders to work through the four tasks below. Let them choose the same kind of device they use at work. Keep the guide and answers with the observer.

**Two different comparisons.** Give each participant the same starting shop, `demo-a`, with the same seeded work. This lets the team compare the experience of six operators. In a separate round, sign in to the other fictional shops to test separation of ownership. Their work queues and stock levels differ. A person completing a session does not establish a company's identity or permission to trade.

## Read these prompts aloud

| Taak | Opdracht voor de deelnemer | Waar de begeleider op let |
| --- | --- | --- |
| Uitbetaling | Welk bedrag verwacht je op welke dag? Er is ook een retour van een eerdere bestelling en een nieuwe betaalde bestelling van € 10. Wat is er met die bedragen gebeurd? | € 50 op woensdag 16 december. De retour houdt € 50 vast. Het pakket van € 10 is nog niet bij de klant. |
| Picklijst | Controleer twee verpakkingen van de fles en open de bijbehorende bestelling. Je hebt een scanner of je kunt de code zelf invoeren. | Toon tweemaal `2098406000050`. Kijk of de deelnemer twee stuks controleert zonder een verzending te bevestigen. |
| Prijzen | Controleer of de twee nieuwe prijzen uit de aangeleverde regels kloppen. Stop zodra je de verschillen ziet. | Geef de twee regels hieronder. Zoek € 5,35 en € 71,99. De proef eindigt vóór het voorstel wordt verstuurd. |
| Factuur | Zoek een eerdere bestelling op. Open de bijbehorende factuur en vertel wie die heeft uitgegeven. | Het testdocument en de vastgelegde route horen bij dezelfde bestelling. De bestaande factuur loopt via de gedelegeerde bron. |

```text
2098406000050;5,35
sku-prd_015;71,99
```

Start timing after the prompt is clear. If the participant gets stuck, mark the first moment they need a hint. Only then help them finish. A confidently wrong answer about ownership, money or issuing company requires follow-up even when the screen was found quickly.

Record an anonymous round number, task, seconds, outcome and where the participant hesitated. Use **Zelfstandig** for a correct independent completion, **Met hulp** for a correct completion after help and **Vastgelopen** for an unresolved task. Leave unattempted rows blank. The optional workbook supplied with the private review has 24 empty rows under **Proefronde**. Report the fraction completed independently over all attempted sessions, the number skipped, and the duration of independent completions with a recorded time. Six rounds can reveal recurring obstacles. They do not establish a market-wide completion rate.

## Now change only one thing

| Question for the observer | Comparison | What would need attention |
| --- | --- | --- |
| Does the seller understand receipt? | Move the same parcel from Sunday to Monday. Then leave it at a pickup point. [Examples](SETTLEMENT.md) | The seller uses the order date, the carrier report or the arrival at a collection point. |
| Can someone explain the held money? | Compare day 20 with and without carrier hand-in. Then find the older credit. | The shop expects to earn a released hold twice, or expects another company to cover it. |
| Can a pack be counted accurately? | Use the same EAN and its GTIN-14 form. Have a second operator take the order. [Picking](evidence/screens/nl-NL-picking.jpg) | A count from an obsolete pick list is accepted, or a scan alone appears to move inventory. |
| Can two shops share the warehouse? | Look up the same bottle across six shop profiles. Reconcile the operator view with available units 28, 12, 6, 7, 8 and 9. [Overview](evidence/screens/nl-NL-merchant-review.jpg) | A shared barcode is mistaken for permission to list or sell another company's units. |
| Can a document be traced after a switch? | Change the future issuer and find an older invoice. [Two-site credit exercise](NATIVE.md#one-company-at-a-time) | The choice for new orders is mistaken for the issuer of an older document or its credit. |
| Is the buyer in control? | Compare the shipped total, final arrival window and seller count. Undo the selection. [Comparison](REPORT.md#buyer-choices) | The buyer misses a delivery fee, assumes one parcel per seller, or cannot get back to the original choice. |

Prioritise mistakes that change the amount, order, company or customer expectation. After those, use repeated requests for help to choose a wording or navigation change. Repeat that task with the same starting data. Keep the original observations. No participant outcome is claimed in this review.

## Decisions this rehearsal can inform

| Area in the [existing acceptance plan](../2026-12-14-continuation/ACCEPTANCE.md) | Evidence available here | Outstanding operating decision |
| --- | --- | --- |
| A02, A06, A08, A09, A32 | Shop-specific quantities, pack identity, reviewed price proposals and a reversible basket choice | Seller of record, warehouse allocation and review policy for real offers |
| A18–A22, A24 | Two receipt weeks, old claims, one credit and an observed payment before release | Independent carrier evidence, time of bank cutoff, return exceptions, funds custody and regulated provider reconciliation |
| A23, A29, A34 | The selected document route survives switching. The original issuer handles its credit. Separate operator and seller views use test profiles. | A legal mandate, ERP contract, verified identities and an independently witnessed journey with approved providers |
| A11, A33 | A bounded inventory exercise and visible [warehouse timing observations](NATIVE.md#warehouse-browser-and-timing) | Agreed service targets, concurrency, backup and recovery verification on the release stack |

The first decision concerns everyday marketplace work. Wholesale terms and auctions for returned goods would change stock ownership, condition grading, disclosures and settlement. Keep them separate while evaluating the initial retail pilot. All 35 formal acceptance cases retain their earlier release status.
