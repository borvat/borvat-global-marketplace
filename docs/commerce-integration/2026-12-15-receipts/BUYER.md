# Keep the buyer's notice and the merchant's hold separate

**Engineering review, 15 December 2026.** The owner fixes the seller forecast and hold rule in [V1.1 §8](../../engineering/BORVAT-Mandate-V1.1-AR.txt). The date of a seller payout cannot decide whether a buyer can withdraw. No deadline, waiver, refund promise or new terms were adopted from the sources below.

## Reproduced on the local service

One paid order contains two parcels and six units. A signed report puts the first parcel in the customer's hands on Sunday 6 December 2026, but the second is only ready at a point. The merchant has one earning date. The buyer submits a notice for one unit on 7 December.

| Event | Buyer | Merchant |
| --- | --- | --- |
| 27 December, one millisecond short of the local anniversary | Initial receipt is on file | €5.01 held |
| Exactly 20 calendar days after the notice, without return evidence, dispute or review | Identical receipt bytes are still available, a replay returns the same record, five units remain selectable | €5.01 released. No bank payment follows |
| Collection on Monday 28 December | New notice for another unit accepted | Parcel dates give Wednesdays 16 December and 13 January respectively. €5.00 held for the second unit |
| Later return of the first unit | Original proof remains accessible | €5.01 credited once, the second hold is still €5.00. The expired amount is no longer counted |

The €0.01 difference is intentional. Two units share a €10.01 pack. [Executable case](../../../tests/commerce-server/carrier.test.mjs) · [Buyer receipt](../../../packages/commerce-server/withdrawal.mjs) · [Overlap and credit allocation](../../../packages/commerce-server/seller-settlement.mjs). Synthetic mailbox only. No email was sent. The illustration exercises quantities, notices and money. It does not adjudicate whether a particular late return qualifies under any contract.

## Public sources reviewed on 15 December 2026

| Market | Source and limited observation | Verification before a live pilot |
| --- | --- | --- |
| EU | [Your Europe, distance selling](https://europa.eu/youreurope/business/selling-in-eu/selling-goods-services/ecommerce-distance-selling/index_en.htm) distinguishes the withdrawal period, exceptions, reimbursement after notification and conditions for awaiting the goods or dispatch evidence. | Do not delay a buyer refund until the seller's Wednesday or day 20. Validate each contract, exception and cost disclosure. |
| NL | [ACM ConsuWijzer, Bedenktijd](https://consument.acm.nl/aankoop-dienst-annuleren/bedenktijd) gives an example of multiple products or components in one order. The general 14 days run after the last is received. | Test split deliveries, notice before possession, weekends and provider evidence. A pickup-ready scan alone cannot close access. |
| BE | [ECC Belgium, online purchase cancellation](https://www.eccbe.eu/en/discover-your-rights/online-purchases/cancelling-an-online-purchase-or-subscription/changed-your-mind-about-an-internet-purchase/) describes a general fourteen-calendar-day period and an extension if the buyer was not informed. | Confirm local requirements and Dutch and French wording with Belgian counsel. The federal page returned an interstitial and was excluded from substantive evidence. |
| DE | [BGB §355](https://www.gesetze-im-internet.de/bgb/__355.html), [§356](https://www.gesetze-im-internet.de/bgb/__356.html) and [§356a](https://www.gesetze-im-internet.de/bgb/__356a.html) cover timing, receipt of the final item or part in specified cases, an online withdrawal function, explicit confirmation and a durable acknowledgment with content and timestamp. | Check the implemented [two German labels](../../../apps/marketplace/src/components/commercial/shop/withdrawal-copy.ts), uninterrupted access, durable delivery, identity recovery and the actual seller's legal responsibility. A locally generated file does not establish real receipt. |
| FR | [Service Public, achat à distance](https://www.service-public.gouv.fr/particuliers/vosdroits/F10485) describes a general minimum of 14 calendar days, with distinct examples for multiple products and regular deliveries. | Verify bundled and recurring contracts, exceptions and French instructions. Keep the date per contract separate from each payout week. |

[Source fingerprints](evidence/sources.json). These are dated public observations and engineering checks. Determine the applicable seller, transaction type, statutory start, potential extension, terms, original freight, accessible withdrawal channel and proof of acknowledgment with a qualified reviewer before enforcing any cutoff. Keep notices available pending that review. The previous [invoice and safety review](../LEGAL-RECHECK-2026-10-24.md) remains historical. This review covers the receipt and withdrawal changes only.
