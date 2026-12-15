# One service desk, separate conversations

**Review of 15 December 2026** · [Run locally](RUNBOOK.md) · [Test record](REPORT.md) · [Research and trade-offs](../../engineering/INNOVATION.md)

The buyer asks BORVAT for help. BORVAT can answer immediately. When a merchant has information the platform lacks, an operator writes a separate question to the relevant shop. Its answer comes back to the operator. BORVAT is responsible for a new answer to the buyer. The owner also requested a separate channel for merchants to get help from the platform.

The change applies to the connected **synthetic team lab** at `82aae33` and is included in the V2 handout built at `5d02d53`. An operator is a test administrator. Real customer support needs narrower permissions and audited access. The regular site keeps real checkout disabled. No email, merchant invitation, carrier request or customer message was sent.

## What each person sees

| Situation | Buyer | BORVAT operator | Consulted merchant | Other merchant |
| --- | --- | --- | --- | --- |
| General question before purchase | Own question and platform replies | Question, language and country | Nothing, no referral available | Nothing |
| Help with a selected offer | Article, variant, chosen shop, country, own messages and BORVAT replies | Same context plus the two separate exchanges if required | Only after referral, relevant listing, new brief and own messages | No question, including when selling the same product |
| Order case before referral | Own messages and customer-facing BORVAT responses | Case history and next step | No conversation or pending counter | Nothing |
| Order case after referral | Same buyer channel and shared status | Complete service history | Separate brief, own answer, status and any outcome code | No access to another shop's case |
| Merchant account, catalogue, stock, shipping, returns or settlement help | Nothing | Eligible shop's private messages | Own shop's private channel, independent of any buyer | Nothing |
| Checkout contact | Own receipt in the originating guest session | No checkout email, phone or encrypted values in the order response | Same protection, including during preparation | No unrelated order data |

A seller making a delivery still receives shipping information such as the recipient's name and postal address for its part of the order. The service operator's order view can also include those fields. **The recipient is still identifiable.** A referred party may infer that there was activity from a status, time or newer version. A confidential dispute may still affect the shop's financial position. No inactive shop can use a pending count to retrieve an unrelated conversation. Legally required trader and product-safety disclosures remain separate.

### An observed conversation

| Step | Visible on the buyer's side | Visible on the selected shop's side |
| --- | --- | --- |
| Buyer asks in French about the Belgian offer | The original question | No question |
| Operator consults the shop | The original question and the waiting state | A new request written for that shop |
| Merchant responds in German | No private response text | Request and reply |
| Operator replies in French | Original question and platform answer | Request and reply |
| Buyer closes the question | The closure is recorded | No customer text |

Before closure the test counted **2 buyer messages, 2 merchant messages and 4 messages for BORVAT** in the respective views. The alternate offer's shop saw zero. The test deliberately lost the first server response. Resubmission recovered the same question. The complete exchange created zero orders. Language selection guides the operator. This exercise includes no automated translation.

[Buyer's view](evidence/screens/question-buyer.jpg) · [Merchant's view](evidence/screens/question-shop.jpg) · [BORVAT's consultation](evidence/screens/question-operator.jpg) · [A mobile order reply](evidence/screens/order-answer.jpg)

## How the separation works

- [Conversation rules](../../../packages/markets/support.mjs) and [order support](../../../packages/commerce-server/support.mjs) accept the actor, clock and state from the service. They build separate histories on the server for order lists, a single order and mutation responses. The service keeps the full revision, so a hidden change still invalidates an older draft. A pre-existing unanswered direct-to-seller case, or an old seller answer with no BORVAT response, returns to BORVAT without rewriting the history.
- [Questions](../../../packages/commerce-server/questions.mjs) bind product inquiries to the chosen public offer, item, SKU, pack size, seller, legal company and country. The server verifies the listing before opening, consultation and seller access. It refuses to pass a question to a substitute shop if the listing is recalled, unpublished, reassigned or unavailable in that market. A general question has no offer. The seller's history, list and count are scoped before paging.
- [Buyer replies](../../../packages/commerce-server/order-feed.mjs) return two integers to the owning guest. One order counts once regardless of how many articles need attention. Only a current platform reply waiting for the buyer counts. No private message, order ID, email or read receipt is included. [The header](../../../apps/marketplace/src/components/commercial/shop/use-buyer-answers.ts) checks on focus, on navigation and every 30 seconds in a visible tab. An unavailable count is hidden. Opening a conversation does not mark it read. Replying or closing changes the count.
- [Merchant assistance](../../../packages/commerce-server/merchant-support.mjs) binds the thread to the shop and legal company and checks membership again on each command. A restricted shop can write only about account help. A disabled session cannot continue. A user associated with the shop cannot act as its independent operator. Include an optional GTIN when opening a catalogue or stock question. The service validates length and check digit, retains leading zeros and compares a 14-digit key for retries. Valid syntax does not prove a product assignment or authorise a data lookup. No account action or financial command is triggered.
- [The forms](../../../apps/marketplace/src/components/commercial/shop/support.tsx) show the recipient. Switching between a merchant and a buyer clears the draft. The service rejects a verbatim copy of the other audience's message on referral or return. A human must still review paraphrases for identifying information. There are no attachments, seller-created customer email addresses or shared reply-all conversations.
- [Session protection](../../../apps/marketplace/src/lib/commercial/workspace-view.ts) binds the connected page to the server's view of the current session. A tab change, focus or broadcast can uncover a change. A stale bound request conflicts even without a broadcast. Old drafts disappear when the view is retired. A lost connection alone cannot prove a switch. Until revalidation a disconnected device can still display earlier content. The label is a concurrency precondition. Independent server checks on the session determine permissions.

The 48-hour service targets, six-hour warning and 14-day order decision challenge window are **exercise settings**. Unavailable or overdue merchant work is visible again to BORVAT. An appeal needs another reviewer. Protected cases can pause release of a return hold. Opening a conversation by itself neither files a return nor issues a credit, transfer or warehouse command. Customer rights and applicable deadlines are independent of these settings.

## Contact data and its limits

| Surface | Enforced in this build | Deliberate limit |
| --- | --- | --- |
| New team-lab orders | [Checkout](../../../packages/commerce-server/store.mjs) accepts test addresses only. The original guest can reopen the protected receipt. Staff responses are assembled from a shipping allowlist. | The server processes the buyer's plaintext during checkout and when returning the buyer's receipt. Control of that session grants receipt access. |
| SQLite and its backup | [Contact protection](../../../packages/commerce-server/buyer-contact.mjs) stores email and phone together using AES-256-GCM. Each order has a new 32-byte salt, 12-byte IV and 16-byte authentication tag. HKDF-SHA-256 derives the key from the guest session secret. Associated data binds the format, order, owner and quote. A separate HMAC covers the canonical checkout replay. | The random bearer token is not stored in the database. Losing the original guest session means losing access to its protected contact. Anyone with the live session secret and database could recover it. The lab has no production key store. Names, addresses, messages and the rest of the database are outside the contact envelope. |
| Historic test rows | Existing buyer receipts remain readable in their original sessions. Staff projections omit old contacts too. A suspect historical address is withheld in full to prevent a misdelivery. | Earlier rows and backups may contain plaintext. No bulk rewrite or claim of retroactive encryption. |
| Questions, reviews and delivery fields | [Contact screening](../../../packages/markets/private-contact.mjs) checks common addresses, phone sequences, domains, links and disguised separators. The service validates the content independently of the form. Older suspect review text stays out of the public catalogue. | This is heuristic. Identifiers can be split, paraphrased or encoded. Valid addresses or numbers can be refused. A GTIN belongs in its structured field. A reviewer's judgement and an incident process are still needed. |
| Existing authenticated routes | [Narrow order tools](../../../apps/marketplace/src/lib/order-privacy.ts) scope reads by the user or seller, project selected fields and constrain updates. [Tracking](../../../apps/marketplace/src/lib/carrier-tracking.ts) uses fixed carrier pages. Status notices never use arbitrary seller links or return a buyer email to the seller. | Tests used a mock transport and local rendering. No live Supabase, permission-policy, email-delivery or provider check. Old external channel imports are a separate integration. |
| Portable demonstrations | The conversation file includes fictional role views recorded from the service. Buyers, service staff and either shop can be selected locally. | Anyone holding the file can inspect **all** its sample data. This teaches the flow. It supplies no account boundary. Offline shopping examples can use browser storage. Never enter real personal data. |

The shipping links use public landing pages checked on 15 December, with no tracking reference, postcode, email or customer identifier in the URL. The directory uses the best available language, including the French-language DPD entry for Belgium. A listed carrier can be code-only, including UPS. A changed destination or unverified carrier must stay code-only until reviewed. A syntactically valid code proves neither parcel ownership nor freedom from indirect identifiers. Synthetic email rendering permits an exact reserved `.test` fixture. No live parcel lookup took place.

## Rehearse a failure

1. Ask a product question and switch shops before submitting. Check the recipient, variant and pack. The old draft is gone. Opening an already submitted question under a different buyer must fail.
2. As the operator, first draft a response to the buyer. Choose consultation instead. The operator must write for that recipient and confirm the choice. Verify that copying the buyer's entire message fails. The selected shop gets the new request. An alternate seller must have no conversation, including in its counters.
3. Switch accounts in a second tab while an unsent message is open. Reopen using the new identity. The old draft and thread must be gone. A request still carrying the old workspace label must fail.
4. Use the [service tests](../../../tests/commerce-server/buyer-contact.test.mjs) for altered ciphertext, mismatched orders, backups and old rows. Use the [order tests](../../../tests/commerce-server/platform-support.test.mjs), [product questions](../../../tests/commerce-server/questions.test.mjs) and [merchant desk](../../../tests/commerce-server/merchant-support.test.mjs) for lost replies, actor mismatch and permissions. The [browser checks](RUNBOOK.md) also inspect the server responses.

## Before handling real customers

1. Decide and document the purposes, legal bases, access rights and retention of delivery, service, returns and statutory invoicing data. Preserve required trader identity and safety disclosures. Assess fulfilment partners and the handling of data-subject requests, backups and incidents in all four markets.
2. Replace disposable guest keying with a managed, versioned key service and independently authorised, audited retrieval by purpose. Plan rotation, revocation, account recovery and tested restoration. Protect logs, backups and existing imports separately. Review every live store policy and export with synthetic identities before onboarding a real account.
3. Keep the buyer inside BORVAT. If external notices become necessary, the platform should send a generic notice and a link to an authenticated inbox. Require explicit authority for any actual messaging. Keep recipient lists, reply headers, tracking pixels, bounce information and customer addresses away from sellers.
4. Test misdirected content, operator misuse, abuse reporting, service time and language coverage. Define an exception path for legally required contact with the right evidence. Verify shipment references against carrier data under an approved contract. Recheck accessibility, false positives and notices before widening access.

These are engineering constraints and recommendations. Sources consulted on 15 December 2026 include the EDPB's [data protection principles](https://www.edpb.europa.eu/sme/learn-the-basics/data-protection-basics_en) and [security guidance](https://www.edpb.europa.eu/sme/be-compliant/secure-personal-data_en), Your Europe's [protection by design and default](https://europa.eu/youreurope/business/governance-and-sustainability/digital-and-data-compliance/data-protection-gdpr/index_en.htm) and the Commission's [DSA overview on marketplace sellers](https://digital-strategy.ec.europa.eu/en/policies/dsa-impact-platforms). [Retrieval record](evidence/sources.json). These checks confer no legal approval.
