# BORVAT Kompas · shopping review

15 December 2026 · NL, BE, DE and FR · [Try V3.1](REPLAY.md) · [Buyer and assistant](ASSISTANTS.md) · [Search eligibility](DISCOVERY.md) · [Invoice register](REGISTER.md) · [Warehouse](NATIVE.md)

> **Private test only.** A shopper can compare a delivered price and return to the exact seller. The local skill, extension and browser tools have been exercised with fictitious offers. No AI platform has listed this store, accepted a feed, linked a real account or received a purchase instruction.

## What to look at first

Open `START.html` or `START-AR.html` from the extracted review kit. Choose the headphones and the second of the two test sellers. The product page should still show the chosen shop at €72.95. Another shop offers €69.95. Try a delivery to Belgium and a maximum including shipping. In the conversational example, changing €24.90 to €24.89 rules out the €19.95 bottle with €4.95 delivery.

On the table page a complementary purchase shows €838 from two shops. Switching the first offer makes €828 through one shop. The one-pack example is priced separately from any existing cart. The buyer can compare sellers, see where the suggestion came from, open the exact offer and decide what to put in the cart. This is a private continuation of the existing storefront. The original `LegacyProductPage` component still matches all 10,888 source bytes from the starting revision. No live shop was replaced.

Dutch remains the default in the Netherlands and Belgium. Belgium offers French as well. German and French are the initial languages in Germany and France. English and Arabic are auxiliary choices. Delivery country is separate from language.

## A practical route to discovery

| Buyer need | What is ready to review | Boundary |
| --- | --- | --- |
| “See a result without signing in” | The connected test shop returns the exact product name, seller, pack, shipping and total in the first HTML response. The hydrated view agrees in seven cases. | Private, uncached and unindexed. The separate search fixtures use reserved test origins. No indexing promise. |
| “Ask my own assistant” | The [skill](../../../integrations/borvat-shopping/skills/borvat-shopping/SKILL.md), four anonymous read tools, optional selection card and separate unsigned desktop package. A supported public browser tab can also expose read tools. | Explicit client support and permissions apply. No private orders, credentials, buyer details, order creation, direct payments or general-purpose access. |
| “Keep the seller I chose” | Public code or specific link. The test shop, plugin and browser agreed on a Belgian offer. After the approved price change from €34.90 to €36.20 including delivery, the buyer had to review it again. | A code has no authority. A lost read prevents handoff. A real cart must still quote again. |
| “Sign in with an AI account” | A separate two-origin local login simulator exercises consent, refusal, signed identity, linking, unlinking and return to cart. The existing email/password and Google paths remain in source. | No real sign-in tested. A provider client, permitted market, real privacy review and specific approval are missing. No automatic linking by email. |
| “Appear in a general search” | A per-market evidence report, structured data and catalogue format exercises. In each launch view there are 29 published test products, 34 available offers, one sold out and one not published. | **Zero offers submitted or ready for public submission.** Fictitious data, channel approval and verified commercial details are separate blockers. See the [channel-by-channel review](DISCOVERY.md). |

The standalone conversation is a demonstrator around the real local selection card. The example uses controls and a deterministic search. In a connected client the host is responsible for interpreting the shopper's words. Access to an assistant's private conversation is unnecessary. Connecting the store, signing in and becoming discoverable are separate actions.

## Other work carried forward

* The [invoice register](REGISTER.md) previously failed above 2,000 portions. The new view delivered every page and exported 5,000 originals, with a €113.55 estimate for a single company in one issue week. Per-page authorization, cancellation, reconciliation and a second seller were checked. No charge was posted. The [possession-based Wednesday rule](../2026-12-15-receipts/REPORT.md) is unchanged.
* The [warehouse comparison](NATIVE.md) repeated the 20-scenario browser cycle with the disposable index. A separate measurement after index removal reduced 59 individual shipment flag queries to one and checked each answer. The original unindexed browser failure and OS isolation issue remain open. No upstream change was made.
* The [service channel](../2026-12-15-receipts/SUPPORT.md) still gives BORVAT the first conversation and sends the consulted shop a separate request. A connected regression ran both the shopper and merchant cases. No provider email was sent. The [innovation register](../../engineering/INNOVATION.md) records the dated public research, alternatives and unmeasured outcomes.

## Evidence and limits

The review started at `4114646` on `feature/borvat-signature`. Commands identify the source actually exercised. Some targeted tests precede a later documentation or presentation change. The archive is a private delivery outside Git. Only source, test fixtures and bounded observations belong in this public branch.

| Record | What it establishes |
| --- | --- |
| [Kit and entry points](evidence/review.json) · [Independent rebuild](evidence/rebuild.json) | The reviewed V3.1 ZIP has 21 members. The 13 guide links were followed in Dutch and Arabic per browser. The independent clean build matched all 19 standalone payloads and all public assets. Generated server differences are explained in the replay guide. |
| [Buyer](evidence/buyer.json) | 680 exact links, reference MCP clients and a real sandboxed UI bridge. Six sign-in cases and seven conversation cases per engine. Browser tools used a Chromium test feature and retired on five private routes. |
| [First response and channels](evidence/discovery.json) | Before/after initial HTML, live local price change, 72 pinned UCP documents, 285 successful schema checks on 95 fixture exchanges and 60 negative controls. No export. |
| [Regression](evidence/regression.json) | 28 selected browser groups including connected orders, lost responses, recall, settlement, customer service and first language. 558 reported automated accessibility scans in those groups had no reported violations. This is a count of scans, with repeated views. Manual assistive-technology and real-device acceptance are still open. |
| [Register](evidence/register.json) · [Warehouse](evidence/native.json) | Baseline failure, pagination and timing, failed and successful site trials, stock recovery, counts, cleanup and remaining holds. Times are local observations. |
| [Command records](evidence/commands.json) · [Public references](evidence/sources.json) | Before-command source identity, exit codes, failed runs, follow-ups, checksums and public retrieval dates. Private raw logs and sensitive values are excluded. [Verify the historical record](verify.py). |

The application suite recorded 156 passing checks and the service suite 308 at the indicated revisions. The final clean executable checkout also ran strict application and script types, lint, 31 buyer and catalogue checks, 27 targeted register checks and five identity checks. These overlapping suites should not be added together. The compiled default and isolated shop builds were checked separately from the team profile.

### What needed correction

* The first comparison browser test exposed a missing English search alias. Mobile sign-in needed a layout fix. The early Team Lab HTML was missing the requested price before JavaScript. The first menu assembly also retained older merchant files. One WebKit run caught a wrong initial market in the merchant preview. New runs check first paint, compare extracted bytes and stop on stale seller information.
* Early driver, type, lint, schema-reference, icon and dependency failures are retained. The corrected desktop manifest was checked with the reference CLI. A test host used matching WebKit dependencies. Firefox and WebKit opened direct files. Managed Chromium denied direct file navigation, so the Chromium checks use the same local bytes through request interception. No browser policy was changed.
* A port conflict blocked a kit boot while another test owned the local storefront. Both modes passed separately after extraction to a new folder. A 900-second warehouse timeout also remains recorded alongside its successful separate replay. The first build comparison found a generated lazy handler name. The revised helper verifies that the import and both references match. Eight changed examples must be rejected.

## Decision

Keep the buyer experience and seller identity checks in the isolated pilot. The next commercial decision is which verified sellers and offers may form a small public catalogue in each country. Before any activation establish a real price and inventory authority, verified product and legal information, eligible channels, actual seller consent, and identity-provider terms. A clean local test does not grant those permissions. No real data, enrolment, payment, invoice, outreach, main merge or deployment was performed. The source review is separate from strict original parity. The 69 original assets, release authorization and foundation evidence remain open.
