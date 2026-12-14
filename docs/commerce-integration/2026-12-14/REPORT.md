# BORVAT • Four-market storefront and fulfilment rehearsal

**Review build, 14 December 2026.** The seller, buyer and administration flows below use synthetic data. The checkout stays disabled in the default application. No hosted service, external account, real stock, money, company decision, email, production migration or deployment was used.

| Reference | Identity |
| --- | --- |
| Review branch | [feature/borvat-signature](https://github.com/borvat/borvat-global-marketplace/tree/feature/borvat-signature) |
| Integration base | [fix/bol-parity-20261103 at ed2c31f](https://github.com/borvat/borvat-global-marketplace/commit/ed2c31f1cabb70c53325381a710843fd2fefec10) |
| Executable snapshot | [1774b0bba5f8899f1e37df2a9ec05d379b214718](https://github.com/borvat/borvat-global-marketplace/commit/1774b0bba5f8899f1e37df2a9ec05d379b214718) |
| Clean content SHA-256 | `dc32d7ff3324f61d20a0236e3abd63b51c9b37af6bffa0aa41ec1b22feb2db16` |
| Handover | [Runbooks](RUNBOOK.md) · [35 acceptance scenarios](ACCEPTANCE.md) · [Evidence](evidence/commands.json) · [Package identifiers](evidence/packages.json) |

The base is the integrated development line containing the original app, offer model, payment port and WMS work. The default branch contains only documentation at the time of comparison. This branch preserves published history. Later documentation and continuity commits have distinct source identities. Measurements below belong to the executable snapshot.

![BORVAT desktop in the Netherlands](evidence/screens/home.jpg)

## Design and country choices

The owner requested a shopping experience familiar to bol.com users. We followed the existing repository’s desktop and mobile layout references for the scale of search, navigation, campaign, category shelves and product cards. BORVAT has its own star wordmark, type, photography, merchandising, copy and interactions. The reference screenshots remain design evidence. The app serves local demonstration assets only. Original recovery and media rights still need separate review.

| Destination | Initial experience | Additional choice | Payment method shown for testing |
| --- | --- | --- | --- |
| Netherlands | Dutch, default for the root URL | `?country=NL` | iDEAL |
| Germany | German | `?country=DE` | Card, transfer option |
| Belgium | Dutch | `?country=BE&lang=fr` for French | Bancontact |
| France | French | `?country=FR` | Card |

The language and delivery selectors have separate effects. Choosing a language explicitly retains it on country changes. English and right-to-left Arabic are secondary language choices across the same four destinations. Currency stays EUR. The offline exercise shows illustrative included rates of 21% NL/BE, 19% DE and 20% FR. The connected test fixtures use zero VAT and identify themselves as such. Postal and telephone checks cover input shape. No address validation, tax opinion, regional payment activation, legal translation approval or real carrier quote is implied.

| Desktop, 1440 px | Mobile, 390 px |
| --- | --- |
| 161 px header, search 640 × 48 at x359 y44. Main campaign 1152 × 324 at x144 y185. First card 172 × 229 at x144 y549. | Two levels for controls and search, 144 px combined. Category drawer, touch rails, full-width filter on department pages. |
| [Shop home](evidence/screens/home.jpg) · [Payment exception](evidence/screens/review.jpg) | [German home](evidence/screens/mobile.jpg) · [French department](evidence/screens/department.jpg) · [Seller shop](evidence/screens/shop.jpg) |

## What shoppers and operators can do

1. Search in a local language, follow an explicit spelling suggestion, open 12 departments, filter by availability, seller and price, compare up to three products and browse a single shop. An empty result never silently changes a filter. The regular catalogue starts with 30 products, 29 public, 33 SKUs, 36 offers and 35 published offers. One synthetic product is waiting for review.
2. Select the exact size, pack and seller. The chosen price and availability follow the SKU through basket and checkout. Suggestions below a product use related activities and available stock. A changed or missing offer needs a fresh choice. A buyer can opt into recently viewed products for the session, clear them and manage local favourites.
3. Inspect a [basket alternative](evidence/screens/basket.jpg). A bottle costs €19.95 at A and €20.95 at B. The same basket also has a €29.95 pot at B. In the separate-order exercise the overall cost falls from €59.80 to €50.90 after a buyer explicitly moves the same SKU to B. Standard delivery costs no longer apply. In the combined exercise the comparison is €54.85 to €50.90. The calculation looks at one seller replacement at a time and makes no claim of a global minimum.
4. Request a destination-bound quote, review its expiry, seller lines and shipping price, then confirm. The test runtime and team lab default to a separate checkout per seller. The offline shop also demonstrates a combined basket. A distinct connected test enables combined orders. A new quote holds no stock. The server owns the payable amount and retries recover the same order after an interrupted acknowledgement.
5. Follow [the order](evidence/screens/order.jpg), cancel an unpaid reservation, check separate seller parcels, report a return, open support, appeal to a second reviewer, submit a review after confirming receipt, print a limited summary or reopen a current offer. A withdrawal notice does not move inventory. Only a separate receipt and inspection dispose of returned stock. Review publication and removal require recorded moderation. A safety recall blocks affected offers and dispatch and notifies affected test buyers.
6. Use an invited third test shop. The operator can return an application for correction. The review belongs to its submitted version. [Admission history](evidence/screens/admission.jpg) remains separate from publication. A second review adds a [third price and stock position](evidence/screens/third-offer.jpg) to the same headphones SKU. The team lab has pre-provisioned identities and exercises no legal business verification.
7. Review seller orders, payment discrepancies, customer messages, parcel exceptions and a [seller calculation](evidence/screens/refund.jpg). The lab applies an illustrative 10% to goods only. €29.95 in goods and €4.95 in standard delivery produce a €34.90 invoice, a €3.00 example commission and a €31.90 illustrative remainder. A full return reverses all three amounts. Conditions are frozen per sale. No commercial percentage, payout or balance is established.

## Ownership and failure behaviour

| Boundary | Authoritative decision in this exercise | Evidence and outstanding limits |
| --- | --- | --- |
| [TanStack app](../../../apps/marketplace/src/components/commercial) | Test runtime, route, interface language, display of the selected offer, explicit consent | Original router and SSR stay in use. The portable host reuses the same React shopping components with hash navigation. The original account path now distinguishes received from paid. |
| [Commerce service](../../../packages/commerce-server) | Recheck quote, seller state, order, status transition and idempotency. SQLite journal records commands before delivery. | [98 local service tests](evidence/logs/service.txt). Test-only identities and storage. The default legacy checkout stays closed. |
| [Inventory](../../../packages/commerce-server/native-receiver.mjs) | WMS owns reservation, pick, packing, shipment and disposition. The shop only projects availability. | [Native cases](evidence/native-cycle.json) and separate [simulations](evidence/connected.json). A simulation never substitutes for a native result. |
| [Accounting](../../../integrations/native-test/borvat_native_test) | ERPNext on fresh sites owns test invoices, credits, receipt and refund entries. | [Rendered and HTTP evidence](evidence/native-compiled.json). Single-seller shipping needs an explicitly configured non-stock service line. Mixed-seller native charges remain blocked without allocation. |
| [Provider](../../../packages/commerce-server/payment-provider.mjs) | Signed events and a separate lookup drive simulated capture and refunds. Inconsistent events become review items. | The local provider and local bank simulator have no PSP or bank connection. No scheduled financial process. No real settlement or chargeback. |
| [Product data](../../../apps/marketplace/src/lib/commercial/catalog-contract.ts) | One master SKU, multiple offers with destination, seller and pack. Product safety, recalls and reviews attach to the correct record. | Product data, safety files, return dates and fees are fixtures. An owner export, operator and market-specific contracts are required before use. |

The modular application remains the only order writer here. SAM has no step on the critical order path. No Mercur adoption, new financial engine, real channel feed, Supabase policy change or permanent hosting choice has been approved by these results.

## Test evidence and limits

- A second clean checkout used the frozen Bun lock. The default, connected test, isolated and portable builds passed. The original default route check returned 404 for the isolated discovery path and 503 for unconfigured provider mail. Package verification extracted the archives into separate directories. Linux was exercised. Windows, macOS, mobile hardware and production networks remain untested.
- [Market checks](evidence/markets.json) cover seven country, language and width combinations. Each checks 12 departments, 29 listing-to-product transitions and 29 products across pagination. Together these yield **203 product transitions and 161 automated accessibility checks**. The scan covers specified WCAG A and AA rules. Screen reader, human accessibility and native-language review remain open.
- [Browser results](evidence/isolated.json) and [extracted local package](evidence/local.json) include no-JavaScript reads, validation, saved basket, confirmation, seller and administration at 320, 390 and 1440 px and six cold-load observations each. [Chromium](evidence/portable-chromium.json), [Firefox](evidence/portable-firefox.json) and [WebKit](evidence/portable-webkit.json) exercised the identical standalone HTML bytes in memory with no other network requests. Browser policies can prevent direct local document navigation. Use the loopback package in that case.
- The [compiled connected flow](evidence/connected.json) includes an interrupted checkout, server restart, two independent reservations, partial returns and cross-role actions. The [team ZIP](evidence/lab.json) uses a local simulated warehouse and payment journal, distinct browser profiles and temporary databases. Its buyer can compare the newly admitted third shop. Both exercises keep provider execution synthetic.
- [Capacity and restore](evidence/capacity.json) use 100 shops, 1,000 synthetic products, 10,000 offers and 50 concurrent local buyers. The grouped payload is 2,261,849 bytes or 76,172 compressed. Flat output is 11,989,573 bytes or 264,614 compressed. The grouped burst made 100 inventory reads, with at most eight concurrent. The runs use different burst sizes. The byte comparison is per response. Grouped catalogue p95 was 209.43 ms and quote p95 was 69.91 ms. The test backup reopened with checks in 18.31 ms. Replaying 50 orders preserved 50 reservations, 50 simulated intents and €1,259.75 total. The store was reopened with the independent simulation records still available. Production SLO, RTO, RPO and cross-service recovery remain unmeasured.
- [Native document trace](NATIVE.md) shows the invoice collisions between independent sites, the partial return and all four destination totals. The [native test summary](evidence/native.json) records the exact WMS and Accounting revisions, upstream checks, byte provenance and cleanup. The local test uses actual ERPNext documents with simulated payment. [Run details](RUNBOOK.md#native-rehearsal) describe earlier failed runs and proof boundaries.
- [Full-tree lint](evidence/lint.json) went from 9,516 errors and 32 warnings to 9,416 errors and 25 warnings. The targeted 83-file run has zero errors and warnings. All 136 files with remaining errors are byte-identical to base. 9,261 errors are formatting, 151 explicit any, three empty blocks and one prefer-const. No bulk rewrite or exclusion was made.
- The baseline source evolution check failed. The updated [change register](../source-changes.json) now verifies 478 unchanged and 21 explicitly reviewed source records among 499, including one move. The original manifest remains immutable. Historic parity and completeness checks still fail, including **69 unavailable original files**. The C1 gate remains ineligible. Keep the old checks visible and separate from this rehearsal.

## Release decision and rollback

Use the review packages with invented details. Keep sales closed. The [acceptance table](ACCEPTANCE.md) preserves the formal plan, remaining gaps and order of work. This change has no production migration or deployment. Stop the lab with Ctrl+C and discard its files. Clear local test data in the review browser. To abandon the review, retain the branch as evidence and continue from the recorded base. If integrated later, revert the scoped integration on a reviewed branch while retaining the history and archived evidence.
