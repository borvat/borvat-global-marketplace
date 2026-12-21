import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { sellerAction } from "../seller-access";
import { validCopy } from "../../catalog/seller-fields";
import { recordProposal } from "../record-proposal";

const fields = {
  product_id: z.uuid(),
  suggestion_type: z.enum(["title", "description"]),
  suggested_value: z.string().trim().min(3).max(4000),
  reasoning: z.string().trim().min(1).max(500).optional(),
  save_suggestion: z
    .boolean()
    .optional()
    .describe("Alleen met toestemming van de verkoper voor dit voorstel."),
  expected_updated_at: z.iso
    .datetime({ offset: true })
    .optional()
    .describe("Neem bij opslag exact listing_updated_at uit de vergelijking over."),
};
const snapshot = z.object({
  id: z.uuid(),
  seller_id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  updated_at: z.iso.datetime({ offset: true }),
});
export default defineTool({
  name: "suggest_product_content",
  title: "Een tekstwijziging vergelijken",
  description:
    "Toon de huidige en voorgestelde tekst. Met aparte toestemming en dezelfde productversie kun je een voorstel bewaren voor beoordeling. Alleen de verkoper kan de tekst via het dashboard toepassen.",
  inputSchema: fields,
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: (input, ctx) =>
    sellerAction(
      ctx,
      "suggest_product_content",
      async ({ db, owner }) => {
        const d = z.strictObject(fields).parse(input);
        if (
          !validCopy(d.suggested_value, d.suggestion_type) ||
          (d.reasoning && !validCopy(d.reasoning, "note"))
        )
          throw Error("unsafe");
        const { data, error } = await db
          .from("products")
          .select("id,seller_id,title,description,updated_at")
          .eq("seller_id", owner)
          .eq("id", d.product_id)
          .maybeSingle();
        if (error) throw Error("unconfirmed");
        const row = snapshot.parse(data);
        if (row.id !== d.product_id || row.seller_id !== owner) throw Error("scope");
        const before = row[d.suggestion_type];
        if (
          before === d.suggested_value ||
          (before !== null && !validCopy(before, d.suggestion_type))
        )
          throw Error("review");
        const preview = {
          product_id: d.product_id,
          listing_updated_at: row.updated_at,
          suggestion_type: d.suggestion_type,
          current_value: before,
          suggested_value: d.suggested_value,
        };
        if (!d.save_suggestion)
          return {
            text: "Vergelijking. Er is niets opgeslagen. Vraag toestemming voor het bewaren van dit voorstel.",
            content: { ...preview, saved: false },
            totals: { saved: false },
          };
        if (d.expected_updated_at !== row.updated_at) throw Error("changed");
        const receipt = await recordProposal(db, {
          p_product_id: d.product_id,
          p_expected_version: row.updated_at,
          p_kind: d.suggestion_type,
          p_before: { value: before },
          p_after: { value: d.suggested_value },
          p_note: d.reasoning ?? null,
        });
        return {
          text: "Dit voorstel staat klaar ter beoordeling in het verkoopcentrum. De producttekst is ongewijzigd.",
          content: { ...preview, saved: true, suggestion_id: receipt.id },
          totals: { saved: true },
        };
      },
      "Controleer de tekst, productversie en openstaande voorstellen in het verkoopcentrum. Opslag is niet bevestigd.",
    ),
});
