# BORVAT innovation register

This is the single register under [V1.1 §7](BORVAT-Mandate-V1.1-AR.txt). Keep dated decisions here, technical acceptance in the corresponding experiment, and the active checkpoint in [execution state](../commerce-integration/EXECUTION-STATE.md). A local trial cannot approve a commercial policy.

## 2026-12-15 · Why this Wednesday?

**Task.** A merchant starts on Payouts with twenty current orders, a return on an older order and a parcel delivered Sunday whose message arrived Monday. Identify which Wednesday applies and explain how changing the physical day would affect cash. Avoid requiring a parcel number.

### Public observations on 15 December 2026

| Source and applicability | Observed | Design inference for BORVAT |
| --- | --- | --- |
| [bol Partnerplatform, Verkoopfactuur](https://partnerplatform.bol.com/nl/idp/verkoopfactuur), Dutch partner information for NL and BE | The period statement adds order income, deducts expenses such as commissions and shipping labels, and accounts for returns in the period they are processed. | Show the difference between the order's age and a hold on today's proceeds. BORVAT reserves at ticket opening under the owner's separate rule. |
| [Shopify Payments, viewing payouts](https://help.shopify.com/en/manual/payments/shopify-payments/payouts/view-details), English general help | The overview groups scheduled and previous payouts by date, displays pending and reserved funds and allows transaction drill-down and export. | Keep one headline amount, its movements, a route to the order and a CSV. Give special prominence to a receipt that crossed the week boundary. |
| [PostNL Track & Trace](https://developer.postnl.nl/integration-with-postnl/use-cases/track-and-trace/) and [Shipping status](https://developer.postnl.nl/integration-with-postnl/api-overview/send-and-track/shippingstatus-webservice/), Dutch carrier's public developer portal | The API documentation distinguishes current from complete scan history, retrieval by reference and updates over a period. | A scan at a point can precede customer collection. Require an authenticated, source-specific meaning before enabling a real route. No receiver signature, personal details or live barcode were requested. |
| [Shopify delivery verification](https://shopify.dev/docs/apps/build/webhooks/verify-deliveries) and [delivery structure](https://shopify.dev/docs/apps/build/webhooks/delivery-structure), public integration documentation | The guidance covers raw-body HMAC verification, delivery identifiers, timestamps and duplicate handling. | Separate the time of receipt, time of report and freshness of transport. Exercise a small independent contract locally. |

These are descriptions of documented capabilities. No competitor account, private flow or brand assets were used. There is no comparative timing measurement of a competitor, guarantee of carrier event semantics or claim about terms in DE or FR. [Source fingerprints](../commerce-integration/2026-12-15-receipts/evidence/sources.json) record the retrieved pages.

### Gap and decision

The previous prototype could explain the date if the merchant already had a reference. A merchant puzzled by the amount may have no idea which parcel to look up. We tested keeping that search, automatically highlighting exceptions and offering a separate calculator. A permanent second statement would risk confusing a forecast with a payment. A single highlighted action from the amount opens a short path from handover to week end to Wednesday. It prioritizes unresolved scans. Any alternative calculation stays in examples and uses a copy of the same ledger. Search remains available.

- **Buyer** sees the same effective handover date in tracking and review eligibility. Arrival at the point alone must never count.
- **Merchant** can open the relevant parcel without typing. An outstanding decision has no payable estimate. An old bank transfer remains visible.
- **Operations** can choose between two recorded times with their corresponding Wednesdays. There is no editable date. A stale page must refresh before displaying a conclusion.
- **Cost and maintenance** use an existing projection, cards in five languages, a calculator-only second projection, and a bounded list of corrections. No new service, purchased data, dependency or subscription. Complexity lies in maintaining locale copy, evidence linkage and the review workflow. A real operation would incur carrier, reconciliation and staffing costs that remain unpriced.
- **Risk** includes a lost reply, cross-shop exposure, a misleading date on a pending decision and undue delay if an entire shop estimate is paused. Treat time in review and the value of unrelated earnings temporarily hidden as harm metrics before widening the exercise.

### Experiment and outcome

| Measure | Starting point | Local acceptance | Observed |
| --- | --- | --- | --- |
| Reference entry after opening Payouts | Click the search field and supply 10 characters in one input event | One activation and zero reference characters | Passed in seven market and language settings in each of Chromium, Firefox and WebKit |
| Accuracy | Handover, later message and Wednesday can all be located using search | Retain all three and explain Sunday as the week end | Sunday 6 December, message Monday 7, due Wednesday 16 in every candidate view |
| Counterfactual and harm | €100 proceeds, old €50 ticket, €50 forecast | Moving one €5 parcel changes only its week, preserves the ticket and causes no cash action | €45 on 16 December and €5 on 23 December. A prior €50 transfer remains recorded once |
| Isolation and recovery | No signed correction workflow in the prior merchant preview | No cross-shop detail, duplicate adjustment, silently chosen time or lost decision | A second shop saw no detail. A stale reviewer could not override a decision. A reload recovered a response lost after commit |

[Method, versions and limitations](../commerce-integration/2026-12-15-receipts/REPORT.md) · [Earlier search](../commerce-integration/2026-12-15-receipts/evidence/screens/before.jpg) · [Tested design](../commerce-integration/2026-12-15-receipts/evidence/screens/desktop.jpg)

**Decision.** Retain in the isolated pilot. The linked route removes the need to know a reference. The measured interactions count browser events after opening Payouts, excluding navigation, scrolling and typing speed. Human comprehension, preparation time, support requests, error cost and satisfaction remain unmeasured.

**Next study, subject to owner approval before outreach.** In six private sessions, counterbalance the two paths with matched examples. Ask the merchant to identify the next amount, date, old hold and the effect of a late report without prompting. Record elapsed time, assistance, mistakes and confidence with no real orders. Proposed usability target is five of six answering correctly without assistance on the first attempt, lower median completion time, no mistaken claim that the example triggered payment and no accessibility regressions. Use errors to revise the design before any wider study. No invitations have been sent.

## 2026-12-15 · Ask once and stay with BORVAT

**Task.** A French-speaking buyer in Belgium has picked one of two offers for the same product. Ask a question, receive the answer in one place and close it. The shop can help without receiving the buyer's private text or a new way to contact the buyer. Separately, a merchant running several shops must report a catalogue issue for the correct legal company.

### Public observations on 15 December 2026

| Source and applicability | Observed | Design inference for BORVAT |
| --- | --- | --- |
| [bol customer service NL](https://www.bol.com/nl/nl/klantenservice/) and [bol Partnerplatform](https://partnerplatform.bol.com/nl/idp/klantvragen-in-je-verkoopaccount), Dutch partner help | The buyer can find partner conversations and bol chats. The merchant overview prioritises the oldest question. The help describes an order-specific masked email available for two months and seller-initiated conversations. | Put unanswered work first. Give the buyer one service desk. A technical email alias would still let a seller initiate contact. The owner wants BORVAT to make that decision. |
| [bol help on a case](https://partnerplatform.bol.com/nl/idp/hulp-bij-een-klantvraag) and [contact methods](https://partnerplatform.bol.com/nl/idp/telefonisch-en-mailcontact-met-klanten), Dutch partner help | Partners can ask for advice on difficult cases. Help covers telephone, email, messaging and attachments. | Provide a dedicated merchant help desk. Obtain the item and pack from the selected offer. Use a separate structured field for a merchant's GTIN. Attachments, direct calls and unsolicited email are outside this trial. |
| [Coolblue NL, English service page](https://www.coolblue.nl/en/customer-service) | A digital assistant offers to connect the shopper with the right expert. | Let the platform remain responsible for finding an answer. Keep judgement and wording with a service operator during the trial. |
| [eBay DE](https://www.ebay.de/help/buying/resolving-issues-sellers/verkufer-kontaktieren?id=4021), [US help](https://www.ebay.com/help/buying/resolving-issues-sellers/contacting-seller?id=4021) and [US contact policy](https://www.ebay.com/help/policies/member-behavior-policies/membertomember-contact-policy?id=4262) | Help covers questions on listings before purchase and help on purchased items. The US policy restricts moving transactions off the platform. | Support both points of need and keep contact details out of commercial messages. General questions never need a merchant. A platform's US policy carries no authority over a European transaction here. |
| [bol seller roles](https://partnerplatform.bol.com/nl/idp/gebruikers-toevoegen), [account safety](https://partnerplatform.bol.com/nl/idp/veilig-omgaan-met-je-verkoopaccount) and [finance](https://partnerplatform.bol.com/nl/idp/financien-pagina-verkoopaccount) | The help describes multiple users, role permissions and the financial information visible in the account. | Test an accidental switch between shops and between buyers before requesting further research. Prefer a recording with fictional data. Keep passwords and customer lists outside the review. |

These observations concern public documentation. No merchant account, protected screen, seller export or private message from another service was used. We have no competitor conversion rates, response times or private API semantics. [Retrieval record](../commerce-integration/2026-12-15-receipts/evidence/sources.json).

### Choice and trade-offs

The previous order flow sent the opening message to the shop and had no equivalent path on the product page. Hiding an email in the page template leaves it in the server response. Forwarding through an alias would require mail delivery, abuse monitoring, expiring routes, reply-header handling and permission to send. A shared thread would still expose the buyer's original words. The pilot instead gives BORVAT two separate views, an explicit switch of audience, a fresh draft and a confirmation on referral. The buyer's language and offer follow the question. The merchant gets a short task. BORVAT can answer directly and remains responsible for the customer reply.

This trades additional service time for a smaller disclosure and one accountable contact. It uses existing test sessions and storage with no new paid service. Ongoing work includes translation, reviewing indirect identifiers, triage, a private response channel, deletion policy and key management. No staffing cost or response-time promise is assumed. The trial does not conceal a trader's required public identity. It leaves statutory information, safety notices and return rights in place.

| Testable outcome | Baseline in the earlier pilot | Acceptance and local result |
| --- | --- | --- |
| Product help | No private pre-purchase conversation | The buyer asked on the selected Belgian offer with no order. A lost opening response and retry created one question. Switching the offer removed the old draft. |
| Disclosure | Opening an order case immediately involved the seller | Zero rows for the merchant before referral, including an alternate seller of the same item. Afterwards the buyer and consulted seller each saw two messages and BORVAT saw four before closure. A competing seller saw zero. |
| Buyer follow-up | Find the order and inspect its history | An actionable count leads to orders with replies or questions. The counter excludes private exchanges. Closing the question clears the count. No read confirmation is sent. |
| Merchant effort | No private account conversation with an item reference | The merchant enters one valid GTIN and the operator sees the original digits. A service retry adds no duplicate. A suspended shop can write only about account help. |
| Harm | A tab could outlive the account behind the browser cookie | Separate shop and buyer tabs were challenged with a change of identity. The old view was closed and the new account received no old draft. This is a cooperative browser guard alongside server scoping. |

[Service design, threats and limits](../commerce-integration/2026-12-15-receipts/SUPPORT.md) · [Test record](../commerce-integration/2026-12-15-receipts/REPORT.md)

**Decision.** Keep mediated help in the isolated review. Defer email relaying and automatic summaries. A case may close at BORVAT without a seller touch. A referral adds a service action and a return trip. Any privacy or cross-company failure blocks widening the trial.

**Proposed validation before launch.** In six authorised sessions use matched examples with a fake order and two competing offers. Compare completion time, merchant typing and routing errors against the earlier private test baseline. Ask the buyer to identify who read the original and where to find the answer. Target five of six completing both tasks unaided and zero wrong-company disclosures. Record operator minutes, unnecessary referrals, queue ageing, missed replies and legitimate GTIN or address rejections alongside satisfaction. Include keyboard, small-screen and screen-reader users. Compare visible-tab polling cost with the service budget at the intended concurrency. These measures require a later study and cannot be inferred from browser scripts.

## 2026-12-15 · What did that invoice cost?

**Task.** A seller wants to check the fee for 20 delegated originals in a week, locate the first paid original and judge the effect of issuing one more. Compare the unit charged, the timing, handling of credits and what can be verified. Prices below refer to the public pages as read on 15 December 2026 and can change. They describe different products and scope. We have no evidence of a competitor's internal cost or relative speed.

| Public observation | Implication for this test |
| --- | --- |
| [bol · zakelijke klanten](https://partnerplatform.bol.com/nl/idp/factuur-voor-zakelijke-klanten), Dutch partner help, describes a seller's responsibility for correct issuance and upload. The platform handles payments. | Make the legal issuer visible, freeze the seller's selection on acceptance and distinguish submission from a download or a statement. No equivalent bol fee is asserted. |
| [Order Printer Pro on the Shopify App Store](https://apps.shopify.com/order-printer-pro), USD listing, shows free use up to 50 **orders per month** and $10 per month for 51–500 orders. | A subscription is predictable, but an order can involve more than one issuer or no delegated issue. Use the event the seller requested. |
| [Billit BE](https://www.billit.eu/nl-be/prijzen/) describes monthly documents, including invoices, receipts and credits, with pricing per business number or separate file. | Use the legal business as the scope and test the cost of processing additional documents even if they earn zero new revenue. |
| [Stripe NL · Invoicing](https://stripe.com/nl/invoicing/pricing) displayed 0.4% per **paid** invoice for Starter and separate Stripe Payments pricing. [Moneybird NL](https://www.moneybird.nl/prijzen/) describes monthly plans for broader accounting workflows. | Avoid depending on the value or payment date of a buyer order for an issuance-only estimate. A fixed subscription or value basis requires a different comparison. |

**Hypothesis.** Charging only for eligible originals within their own tier gives a small merchant a legible allowance and a high-volume merchant a decreasing next price. With retroactive pricing a merchant issuing one more invoice at 1,000 would see the bill drop by €9.88. The incremental approach takes the next two cents instead. Keeping credits free avoids a direct disincentive to correct an order. The buyer remains outside this service charge.

| Measure | Starting point | Local result and acceptance criterion |
| --- | --- | --- |
| Understand and verify a charge | The earlier register gave the document source and value only. A document value cannot identify its fee. | See the selected week, €0.70, €0.07 next and the breakdown. A single filter finds number 11 without typing. One click opens the associated order. |
| Seller effort | No full weekly statement of originals | For 20 synthetic originals, all rows matched the selected week, with ten free and ten at €0.07. A filtered view cannot silently export a different scope. |
| Monetary error or data leakage | A price model could count a download, double bill a replay, reveal another company or change a transfer. | One retry, a credit and a change of issuer left the original totals unchanged. Test a deposit date, a lost reply across midnight and two companies. Reject disagreement and any spreadsheet formula. No buyer or order key belongs in the fee CSV. |
| Economics and maintenance | No supplier quote or audited company cohort | One fee function feeds both views. The [cost worksheet](../commerce-integration/2026-12-15-receipts/INVOICES.md) warns when incremental processing at the given document mix reaches the last two-cent rate. Measuring actual margins remains open. |

**Decision.** Keep as an optional preview. No recurring worker, accounting write, provider fee or authority to charge is added. Reusing the scoped register limits exposure but still costs a read of the history and a sort. The pilot has an explicit size guard. At production scale, reconcile a company-scoped event journal with immutable statement versions and a separate process for late adjustments. Retain the cost study only as long as it helps evaluate a real quote.

**Before activation.** With approved, fictitious study data, counterbalance the old register and the preview. Ask each participant to identify the next price, explain the first non-free original and find a credited invoice. Record median task time, incorrect answers, unnecessary exports and any confusion with net payout, plus weekly cost at the observed mix. Reject any disclosure or cent discrepancy. Only expand if comprehension improves, support effort stays sustainable and measured unit economics work at the highest tier. No merchant was contacted for this review.

**Follow-up for the accountant, 15 December 2026.** A blended monthly rate cannot show whether a warehouse serves several outlets of one legal company or separate customers. The [13-week example](../commerce-integration/2026-12-15-receipts/invoice-study/portfolio) gives each outlet one number and calculates the six bands once per distinct legal seller and week. In the [fictional exercise](../commerce-integration/2026-12-15-receipts/evidence/portfolio.json), only the relationship between the first two outlets changed. The fees differed by €4.06 and fixed costs by €13 over 13 weeks. Testers should be able to explain both effects without entering a customer name or linking to an ERP. The calculator, worksheets and CSV remain outside the ledger. Workbook formula protection addresses accidental changes only. Updating the policy requires a new comparison with independent calculations before reuse.

## 2026-12-15 · Keep the offer I chose

A Belgian shopper asks a buying assistant for a bottle under €25 and follows a recommendation. Can the shopper find the right pack, verify the delivered price and return to that particular seller even if another shop now has the cheapest offer? A search based only on title or GTIN cannot answer that last question. The same issue arises when pairing two items on BORVAT.

### Public observations on 15 December 2026

| Source and scope | What the publisher describes | Inference for BORVAT |
| --- | --- | --- |
| [bol partner platform](https://partnerplatform.bol.com/nl/idp/koopblok), Dutch | Total price including shipping and VAT, delivery and seller performance matter for the koopblok. Weighting differs across categories. | Distinguish the shopper's chosen offer from an automatic ranking. Present the total and explain where delays come from. We did not reproduce a ranking algorithm. |
| [Coolblue](https://www.coolblue.nl/advies/koptelefoons.html), Dutch headphone advice | Place of use and comfort help a shopper choose. | Start with the buyer's constraints. Leave subjective properties blank until product evidence supports a claim. |
| [Amazon](https://www.aboutamazon.com/news/retail/alexa-for-shopping-ai-assistant), article including DE and FR | Alexa for Shopping accepts questions in the main search bar and offers shopping guides and product insights. | A short way back into the existing search box may be easier than remembering the full model name. Keep the buyer in charge of sharing a choice. |
| [Shopify](https://shopify.dev/docs/agents/catalog) and its [merchant guide](https://help.shopify.com/en/manual/online-sales-channels/agentic-storefronts) | A single storefront catalogue and wider product discovery have distinct audiences and access conditions. | Build a narrow read interface and validate external product data separately. Shopper identity is a third decision. |
| [UCP catalogue](https://ucp.dev/2026-08-25/specification/shopping/catalog/), [Google](https://developers.google.com/merchant/ucp/guides/merchant-center/overview) and [OpenAI](https://developers.openai.com/plugins/plugin-guidelines) | Protocols, merchant participation and approval for tool distribution have separate requirements. | Test formats with fictitious positive controls. Hold an item if its evidence, coverage or channel permission is missing. |

[Source hashes and retrieval times](../commerce-integration/2026-12-15-shopping/evidence/sources.json) cover public pages. No signed-in research, competitive timings, private sales history, imitation artwork or claimed market advantage.

### Experiment and decision

The original product link could return to a default seller. An initial direct request to a specific test offer also lacked the product title and exact delivered total before JavaScript. We considered a saved profile, a GTIN-only link and a public offer reference. The first requires identification and retention. The second can silently switch sellers. We chose a short, copyable reference with check digits, a fresh lookup and a buyer review step if anything material changes. The same grouping logic explains a complementary purchase on the product page. We kept ordinary sign-in independent. No shopper has to grant an assistant account access to compare offers.

| Test | Expected benefit | Result and decision |
| --- | --- | --- |
| Follow a choice from a chat, a tab or a pasted code | The buyer can verify a delivered price. The merchant keeps credit for the chosen offer. The platform can explain a discrepancy to support. | In the [isolated shop](../commerce-integration/2026-12-15-shopping/ASSISTANTS.md) a Belgian total moved from €34.90 to €36.20. The old selection required review. A failed read stopped the handoff. Retain the prototype. The code is public and grants no rights. |
| Show the cost of a suggested pair | A buyer can judge a real combination without adding it to a cart. Shops can avoid confusion about extra deliveries. BORVAT can test whether pair suggestions are useful. | A table and plates changed from €838 to €828 as the buyer switched sellers. Retain the separate, labelled one-pack estimate. Never overwrite the basket quote. |
| Reach an unconnected shopper | A buyer can open a specific result. A seller can identify missing publication evidence. BORVAT can expand only where the offer can be honoured. | The [discovery study](../commerce-integration/2026-12-15-shopping/DISCOVERY.md) distinguishes visible pilot pages from validated fixtures. No pilot offer cleared publication. Defer enrolment, live identity and public distribution. |

**Cost and limits.** A text-only lookup is the smallest change. An embedded card adds roughly 1.54 MB before transport encoding, a host compatibility matrix and translated labels. A public service would require current inventory reads, abuse controls, cache invalidation, seller verification, accessibility review and provider-specific maintenance. No paid dependency or API call was activated. Measure requests, response latency and support minutes per successful handoff before estimating unit cost.

**Decision criteria for a permitted study.** Alternate the present product search and Kompas with the same destination, budget, alternative seller and changed-price task. Record the baseline first. Compare median time to the correct offer, wrong pack, wrong seller, stale-price acceptance, abandonment, buyer confidence and seller minutes correcting an order. Measure support cost and the distribution of eligible seller impressions to detect disadvantage to smaller sellers. Keep the change only if correct completion is easier, merchant effort and order errors do not rise, and there is no silent price substitution or disclosure. No participant was contacted. The machine checks establish correctness on specific fixtures. Customer satisfaction and real savings remain unmeasured.

### Scale follow-up for merchants

The [register study](../commerce-integration/2026-12-15-shopping/REGISTER.md) follows the earlier weekly invoice experiment. Rejecting a whole register at 2,001 originals stops a successful merchant at precisely the wrong time. A larger response cap would still transfer the entire history. Page and export a single verified revision instead. Keep the temporary read projection only for the test service. Check time to find an older invoice, repeat exports and row errors in the same private study. Any partial export or cross-company read rules it out. The [warehouse experiment](../commerce-integration/2026-12-15-shopping/NATIVE.md) similarly compares repeated lookups against one bounded batch on disposable sites. Keep it diagnostic pending a separate concurrency and operational review.

## 2026-12-20 · Two packs inside one return

A seller receiving two packs for the same order needs to identify the sealed pack and the damaged one without entering a second credit or releasing inventory. The connected test receiver already handles independent quarantine and financial decisions, including earlier partial returns. The new [desk exercise](../../apps/seller-center/src/return-checks.mjs) addresses the smaller shop's inspection work, with no route from a recommendation to a warehouse command.

| Public source, examined 20 December | Observation | BORVAT decision |
| --- | --- | --- |
| [Coolblue Belgium in Dutch](https://www.coolblue.be/nl/tweedekans) and [French](https://www.coolblue.be/fr/deuxieme-chance) | The second-chance range describes returned products and distinguishes condition. The Dutch explanation covers checking, cleaning and possible repairs. | Distinguish an opened pack from a sealed one before proposing a second review. No automatic resale or value estimate. |
| [Shopify Help, general merchant workflow](https://help.shopify.com/en/manual/fulfillment/managing-orders/returns/processing-returns) | Processing follows receipt and inspection. The seller may select a location to restock and may refund later. | An independent warehouse operator would need to make the physical decision. A test credit never creates sellable stock. |
| [Regulation (EU) 2023/988](https://eur-lex.europa.eu/eli/reg/2023/988/oj/eng), recital 16 and articles 2, 5 and 6 | Product safety remains relevant to returned goods. Applicability, exceptions and product-specific requirements need review. | Isolate unresolved risk. Hand off safety, recall, title and data erasure to qualified people before any operational pilot. The exercise cannot verify those conditions. |

**Hypothesis.** For a mixed return a pack-level history plus an outstanding-work link saves the seller a manual spreadsheet reconciliation. One quick flag for the whole case costs fewer clicks but cannot trace a recount to an individual pack. The buyer keeps a separate remedy. The shop records facts once per pack. BORVAT can see where a second check is needed without collecting a buyer's message or a device identifier.

**Experiment.** Use two packs of two on test order `BV-N-984`. A different GTIN is rejected. One counted unit leads to a recount. A complete sealed pack may be referred for a stock check. The other may be referred for repair. Two further checks of pack two retain a combined safety and privacy alert and the four records. The alert survives a reload in that shop and does not appear in the sibling shop. The preview has no financial effect. Advice stays provisional even after the test credit. One ticket per parcel in this desk, with a pack ordinal in place of a physical label. That is insufficient for real custody.

**Cost, risks and decision.** Keep as an optional local exercise. It adds a scanner step and a control choice per pack, plus a review queue. Measure time to identify the correct pending pack, duplicate handling, assistance and corrections against today's manual reconciliation. For harm, track false releases, hidden hazards, exposure of buyer data and changes in the buyer remedy or seller balance. Any such change stops expansion. A scoped durable receipt, physical pack labels, trained independent reviewers and an approved clean-up policy are prerequisites for any live study. No auction or production workflow has opened.

## 2026-12-20 · Which task needs me first?

**Observation in the Netherlands.** The [bol help for partners](https://partnerplatform.bol.com/nl/idp/klantvragen-in-je-verkoopaccount), read 20 December, describes prompt replies to customer questions. [Shopify Inbox](https://help.shopify.com/en/manual/inbox/conversations), general merchant documentation read on the same day, describes unassigned conversations and human handover. Neither source supplies a BORVAT service target. The dates in this exercise belong to the sample only.

**Gap.** A fixed queue put shipping before every reply. In the example the first request is due at 14:45 and the first three parcels at 16:00 Amsterdam time. The previous clock still said two hours after all three had been handed over. The next six were due a day later. A tab left open through midnight showed three orders instead of nine.

**Trial and alternatives.** The [workday](../../apps/seller-center/src/day-plan.mjs) uses a persistent safety warning first. Other groups with deadlines up to today are ordered by the earliest time, with a stable tie break. Inspection, remaining pack checks, a settlement needing attention, invoices and low stock follow. Later deadlines and incomplete setup stay accessible. The notice menu uses the same list. A deterministic link is easier to explain and recover than a model deciding whether to reply, dispatch or issue a document. The list still works if the highlighted action is ignored. The test clock advances in the open tab. Reload starts from the saved exercises. No journal entry, service deadline or new permission is generated by time alone.

**Measurements and limits.** The [browser task](../../apps/seller-center/scripts/focus-browser.mjs) opens the same service request twice before entering any reply. Going through the group takes two button clicks. The single proposed link takes one. Three handovers then become the earliest group. The [clock controls](../../apps/seller-center/scripts/deadline-browser.mjs) exercise exact local midnight, two shops sharing an allowance, an expiring hold and an unfinished draft. This measures a scripted route. It cannot establish time saved by people.

**Decision.** Keep as an optional convenience in the local desk. The seller gets a reason and a shorter path. The shopper may get a faster reply. BORVAT needs to watch for stale deadlines and missed lower-ranked tasks. Cost is a small local calculation at the next minute, applicable time boundary or user action. Compare elapsed time, actions, incorrect first choices, help and overdue handovers with the grouped list in a permitted human study. Stop if it encourages premature handover, damages response quality or hides a safety case.
