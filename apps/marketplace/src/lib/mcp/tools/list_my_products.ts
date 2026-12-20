import { defineTool } from "@lovable.dev/mcp-js";
import { sellerAction } from "../seller-access";
import { listingReport, pageInput } from "../seller-catalogue";
export default defineTool({
  name: "list_my_products",
  title: "Mijn producten",
  description:
    "Eén pagina van de basiscatalogus van de verkoper, inclusief concepten. Controleer has_more.",
  inputSchema: pageInput,
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: (input, ctx) =>
    sellerAction(ctx, "list_my_products", (scope) =>
      listingReport(scope, "list_my_products", input),
    ),
});
