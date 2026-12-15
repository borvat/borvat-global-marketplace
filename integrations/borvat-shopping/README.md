# BORVAT Kompas · local shopping pilot

The bundled plugin is a read-only test with fictitious offers. It contains no production login, public service, registered app ID or checkout. A compatible assistant must load the plugin or connect to its MCP server. A ZIP alone does not add a store to any provider’s search results.

## Try it locally

1. Unzip the package. Open `BORVAT-Kompas.html` in a modern browser for the visual shop. No service is required. The shop starts in Dutch for the Netherlands. Choose another country or language from the header.
2. Use Node.js 24 and a client that supports Agent Plugins 1.0.0 and local stdio MCP. Load the folder containing `plugin.json` if supported. For a client with manual MCP settings, set the executable to `node` and pass the absolute path to the unpacked `server.mjs` as a single argument. The client starts the process. Do not copy tokens or set environment variables. Clients without skill support can still call the tools by name.
3. Try “Find a BORVAT thermos for Belgium with delivery for up to €25.” For a comparison ask “Compare the sellers of the same lavender headphones in the Netherlands for up to €75 delivered.”
4. The offline server reads a reviewed baseline in memory. It cannot see edits, saved lists or a cart in your browser. Ask for the exact `shopCode`. Paste that short public reference in the main search bar or Kompas. The shop checks the destination, seller, pack, delivery window and total before you open the product. A code is a test catalogue locator with transcription checks. It is never a guarantee, discount, identity credential or inventory reservation. The alternate fragment starts with `#/product/` when appended to the filename.

## Compare in a compatible conversation

The four data tools work with text-only clients. A host that advertises `io.modelcontextprotocol/ui` and the `text/html;profile=mcp-app` MIME type can request `show_borvat_selection`. The presentation step reads the latest public offers for up to four exact IDs. Use stdio or the 2026-07-28 request metadata. Legacy HTTP remains stateless and text-only.

The card uses a bundled image set, needs no internet connection and can recheck the shortlist through a supporting host. Selecting a row stays within the card. Only the separate sharing button can send the selected public offer ID, country and display language to the assistant. The Team Lab button can instead ask the host to open an exact loopback product link. It first rechecks the shortlist. A change requires another explicit choice and a failed read stops the handoff. Hosts without rechecking support can only show a manual path in Team Lab mode. No checkout runs from a card.

In browsers with WebMCP enabled, public pages also register four read-only tools for the country and language shown in the shop. Kompas can disable them in the current tab. The browser manages its own tool permissions. The tools are withdrawn on private screens. Tool availability depends on the client and does not guarantee inclusion in general shopping results.

## Test a changing catalogue

With the BORVAT Team Lab running on this same machine, add `--team` as a separate server argument. Only the public grouped catalogue at `http://127.0.0.1:4175/api/commerce/catalog?view=grouped` is read. There is no fallback to embedded prices when the lab is offline. Only the reviewed test identities are eligible. Synthetic sellers added for a different exercise are intentionally outside this review.

For a local Streamable HTTP client, run `node server.mjs --http` or `node server.mjs --http --team` separately and use `http://127.0.0.1:4193/mcp`. Stop it with Ctrl+C. Keep the listener on loopback. Do not expose it through a tunnel or publish it. The HTTP server does not accept cookies, credentials or other browser origins.

The pilot implements the discovery, list, call and ping subset for revision 2026-07-28 and the initialization path for 2025-11-25. It does not provide a public directory listing or sign-in. Tool arguments are limited to product keywords, country, language, budget, date, limits and offer IDs. Never include a buyer address, payment details or a chat transcript. The client you choose controls its own chat history and permissions.

To remove, disconnect the client and delete the extracted folder. Browser-local test state remains under the test shop’s own reset controls.
