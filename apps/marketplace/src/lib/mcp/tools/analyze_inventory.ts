import { defineTool } from "@lovable.dev/mcp-js";
import { sellerAction } from "../seller-access";
import { listingReport, pageInput } from "../seller-catalogue";
export default defineTool({
  name: "analyze_inventory",
  title: "Mijn lage voorraden",
  description:
    "Eén pagina met gepubliceerde producten van deze verkoper met maximaal vijf stuks in de basiscatalogus. Geen bevestiging van vrije magazijnvoorraad.",
  inputSchema: pageInput,
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: (input, ctx) =>
    sellerAction(ctx, "analyze_inventory", (scope) =>
      listingReport(scope, "analyze_inventory", input),
    ),
});
