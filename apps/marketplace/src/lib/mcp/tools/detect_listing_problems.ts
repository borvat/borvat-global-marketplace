import { defineTool } from "@lovable.dev/mcp-js";
import { sellerAction } from "../seller-access";
import { listingReport, pageInput } from "../seller-catalogue";
export default defineTool({
  name: "detect_listing_problems",
  title: "Welke artikelen verdienen aandacht?",
  description:
    "Controleert per pagina van 24 artikelen de titel, primaire foto, beschrijving en opvallende prijzen. Ook een pagina zonder opmerkingen kan een volgende pagina hebben. Geen automatische wijzigingen.",
  inputSchema: pageInput,
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: (input, ctx) =>
    sellerAction(ctx, "detect_listing_problems", (scope) =>
      listingReport(scope, "detect_listing_problems", input),
    ),
});
