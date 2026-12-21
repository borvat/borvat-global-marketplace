import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { catalogueRead, recommend, priceWarning } from "../account-catalogue";

export default defineTool({
  name: "get_recommendations",
  title: "Aanbevelingen voor jou",
  description:
    "Toon beschikbare alternatieven in categorieën uit je laatste vijf bestellingen. Alleen verzonden en als bezorgd gemelde artikelen tellen mee. Zonder bruikbare categorieën zie je recente producten.",
  inputSchema: { limit: z.number().int().min(1).max(20).optional() },
  annotations: { readOnlyHint: true, idempotentHint: false, openWorldHint: false },
  handler: ({ limit }, ctx) =>
    catalogueRead(ctx, "get_recommendations", async (db, actor) => {
      const result = await recommend(db, actor, limit);
      const count = result.recommendations.length;
      return {
        text:
          count +
          (result.based_on === "catalogue"
            ? " recente producten. "
            : " aanbevelingen uit recente categorieën. ") +
          priceWarning,
        count,
        content: result,
      };
    }),
});
