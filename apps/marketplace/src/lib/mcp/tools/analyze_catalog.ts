import { defineTool } from "@lovable.dev/mcp-js";
import { sellerAction } from "../seller-access";
import { catalogueTotals } from "../seller-catalogue";
export default defineTool({
  name: "analyze_catalog",
  title: "Mijn catalogus in cijfers",
  description:
    "Alle basisproducten van dit account. Inclusief concepten en gepauzeerde producten. Een ontbrekend beeld of zwakke tekst vraagt aandacht.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: (_input, ctx) => sellerAction(ctx, "analyze_catalog", catalogueTotals),
});
