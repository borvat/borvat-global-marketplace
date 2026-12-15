# Find a BORVAT offer and keep the buyer's choice

15 December 2026 · [Review](REPORT.md) · [Repeat locally](REPLAY.md) · [Channel evidence](DISCOVERY.md) · [Observed checks](evidence/buyer.json)

## The shopper's experience

A buyer asks for a thermos under €25 delivered to Belgium. For the strict limit, the client uses 2,499 cents. A €19.95 bottle with €4.95 delivery qualifies at €24.90. A second example asks for a lavender headset. In the Dutch sample, choosing the €72.95 seller after seeing the €69.95 offer keeps that second seller through the conversation, first response and interactive shop. The choice carries no authority to buy.

On the table page the suggested plates show what both cost together. Selecting shop B produces €838. Switching to A gives €828. The calculation uses one pack of each, the selected first seller and the actual delivery grouping for the companion offer. It excludes any existing basket. The label explains the editorial link or the shared department. No sales history, inferred buyer profile, fabricated review or promoted placement is needed. A separate checkout quote still governs any basket.

Three distinct actions matter. People can learn about public products anonymously, choose to make BORVAT available in a compatible assistant, and separately choose how to sign into their shop account. Sign-in is never required for the four public tools.

## Where an assistant can read

| Surface | Local capability | Boundary |
| --- | --- | --- |
| [Kompas](../../../apps/marketplace/src/components/commercial/shop/assistant-view.tsx) | Search by product, delivery country, budget and date. Compare the same pack and review a short shareable message. | A deterministic search and an explicit copy action. Nothing is sent to an AI service. The text excludes the raw query, private URL fields, cart and profile. |
| [Standalone conversation](../../../apps/marketplace/scripts/shopping-cards/demo.ts) | Test a selection card and open the exact product locally with no provider account. | An illustrative host using the compiled card. The example question is constructed from controls. It does not interpret arbitrary natural language with a model. |
| [Agent skill](../../../integrations/borvat-shopping/skills/borvat-shopping/SKILL.md) and [public MCP](../../../apps/marketplace/scripts/shopping-server.mjs) | Install in a compatible local host or point its stdio configuration at the unpacked server. Free-text interpretation is up to that host. | Only synthetic data. A host may process the user's chat and tool results. No general ChatGPT import, discovery, ranking or distribution claim. |
| [Browser integration](../../../apps/marketplace/src/components/commercial/shop/use-site-tools.ts) | When supported, a public shop tab registers the four data tools with its country and language. Kompas has a per-tab switch. | Top-level secure context. Withdrawal on private views, invalid state and unmount. Browser permissions still apply. The actual Chromium test used a local WebMCP test feature. Compatibility is variable. |
| [Desktop package](../../../integrations/borvat-shopping/desktop/README.md) | Offline Node package for clients implementing the MCPB format. | Unsigned. No external API or Team Lab switch. Manifest, extraction and server were tested. No installation into an end user's Claude Desktop account or directory. |
| [Sign-in rehearsal](../../../apps/marketplace/scripts/identity-lab/START.txt) | Browser redirects and a signed identity exchange between two local processes. | Synthetic users and provider. No credentials, partner registration, production token or automatic joining of accounts. |

### Tool contract

The isolated server shares the [catalogue rules](../../../apps/marketplace/src/lib/commercial/shopping-assistant.ts) with the store. A source must match reviewed product, shop, SKU, pack size, availability, market and labels. The server refuses to expose a newly invented association or seller-authored instruction. Publication in the store alone cannot make arbitrary text an assistant instruction. The narrow catalogue is a deliberate trust boundary. It can omit a new legitimate seller until review. It reports no private stock counts, buyer information, addresses or contact data.

| Tool | Purpose | Important constraint |
| --- | --- | --- |
| `search_borvat` | Return a representative product offer and the eligible IDs under each result | Inclusive integer-cent limit and latest acceptable delivery date. Keep the matching IDs, including colour constraints. |
| `get_borvat_product` | Inspect one offer, its description, other sellers and variants | An unavailable selection returns null. A related variant is a separate choice. |
| `compare_borvat_offers` | Compare two to four exact offers | State whether this is the same pack before interpreting price differences. |
| `find_borvat_pairings` | Explain and price a complement | Use the combined total for each alternative. Check both arrival ranges. |
| `show_borvat_selection` | Display up to four current offers in a supporting host | Conditional presentation tool only. Text-only hosts see four data tools. The card does not place an order. |

A test plugin accepts stdio, or an explicitly selected HTTP endpoint on `127.0.0.1:4193/mcp`. Offline mode uses the bundled baseline. The optional `--team` mode reads only the grouped public catalogue from `127.0.0.1:4175` at request time. It omits credentials and referrers, refuses redirects, caps the body at 1 MiB and has a timeout. It will not replace a failed connected answer with the bundled example. The older application MCP, associated accounts and shop operations are outside this server.

The 2025-11-25 client path uses initialization. The 2026-07-28 request path accepts version and capability metadata on individual calls. Legacy HTTP remains stateless and text-only. Capability negotiation for the HTML resource is required on supported transports. Standalone HTTP is a developer check, without internet hosting or an OAuth authorization service.

### From the card to the store

The resource uses a content-derived URI, bundled imagery and a restrictive content security policy. The sandboxed card validates selected IDs, filters, market, currency and returned terms. Its separate share button may send the chosen public ID, destination and display language to the host. A connected open action refreshes the quote. Even a one-cent change needs a further decision. Failed reads, lost stock, an inconsistent refresh, an unsupported host action or a missing date under a deadline block the affected action. The host chooses whether to permit a local link.

A short `BV1` reference works without clickable links. Paste it into the shop's search bar or Kompas. It encodes the public destination and language, a CRC32C-based offer fingerprint, a terms fingerprint and a mod-97 check. A unique current match is required. Review a different destination, changed amount or estimate before opening. The reference contains no customer identity and grants no entitlement. It is forgeable, can collide and cannot authenticate a link, reserve inventory, hold a price or replace a GTIN. Always read the current product, show the selected seller and check the checkout quote.

### Real login prerequisites

The existing [auth route](../../../apps/marketplace/src/routes/auth.tsx) contains conventional email/password and Google paths. Live sign-in has not been exercised. The optional rehearsal builds separately. The test guest, email, Google and ChatGPT buttons never ask for real credentials. The simulated OpenID Connect provider uses ephemeral signing keys and the relying party requests `openid` only. The code flow checks PKCE S256, state, nonce, issuer, signature, audience, freshness, browser binding and one-time use. Account identity is scoped to issuer, client and subject. A matching email is insufficient. Linking requires fresh proof of control of the existing account and an explicit additional confirmation. Denial, conflicting ownership, unlink and sign-out are independent cases. A restart loses the identity directory. A test basket stays in its browser.

For a real implementation, first obtain specific approval and [provider access](https://developers.openai.com/siwc/request-client-id). Confirm the current [website flow](https://developers.openai.com/siwc/website), [merchant guidance](https://developers.openai.com/commerce/guides/integrate-sign-in-with-chatgpt) and display terms for the assigned client. Register exact HTTPS callbacks, bind the existing account system, keep proof and tokens server-side, pin issuer and JWKS policy, support rotation, abuse limits, session revocation, conflict recovery and account deletion, and test with authorized provider accounts. Preserve guest access and conventional login during rollback. Neither this step nor holding a ChatGPT account installs a shopping plugin.

### Standards and scope

Public pages reviewed 15 December 2026 include the [Agent Plugins specification](https://agent-plugins.org/specification), [Agent Skills](https://agentskills.io/specification), [OpenAI plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines), [MCP 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28), [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview), [Chrome's imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api), [ChatGPT site tools](https://learn.chatgpt.com/docs/webmcp), [Claude local MCP](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop) and [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html). The [retrieval record](evidence/sources.json) dates these observations. Protocol checks cover the exercised operations and representations only.
