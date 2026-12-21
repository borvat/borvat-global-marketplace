import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { readTransition, sellerTransition, sellerQueue } from "../../seller-operations";
import { carriers } from "../../carrier-tracking";
import { sellerAction } from "../seller-access";

const fields = {
  order_item_id: z.uuid(),
  status: z.enum(["processing", "shipped"]),
  tracking_carrier: z.enum(carriers).optional(),
  tracking_code: z.string().min(4).max(48).optional(),
  expected_updated_at: z.iso
    .datetime({ offset: true })
    .describe("Exacte updated_at van de getoonde regel."),
  confirm_update: z
    .boolean()
    .optional()
    .describe("Pas na controle en uitdrukkelijke bevestiging door de verkoper."),
};
export default defineTool({
  name: "update_order_status",
  title: "Voorbereiding of verzending registreren",
  description:
    "Toon de regel en de voorgenomen stap eerst zonder confirm_update. Alleen nieuw naar in verwerking of in verwerking naar verzonden. Voor verzending zijn vervoerder én verzendcode verplicht. Bevestig eerst de overdracht. Geen bezorgbevestiging, annulering, etiket, e-mail of uitbetaling.",
  inputSchema: fields,
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: (input, ctx) =>
    sellerAction(
      ctx,
      "update_order_status",
      async ({ db, owner }) => {
        const {
          order_item_id: itemId,
          status,
          expected_updated_at: expectedUpdatedAt,
          tracking_carrier: carrier,
          tracking_code: code,
          confirm_update: confirm,
        } = z.strictObject(fields).parse(input);
        if (!!carrier !== !!code) throw Error("tracking");
        const action = readTransition({
          itemId,
          status,
          expectedUpdatedAt,
          ...(carrier && code && { tracking: { carrier, code } }),
        });
        if (!confirm) {
          const current = await sellerQueue(db, owner, {
            item_id: itemId,
            status: status === "shipped" ? "processing" : "new",
          });
          const row = current.lines[0];
          if (!row || row.updated_at !== expectedUpdatedAt) throw Error("stale");
          return {
            text: "Controleer de regel en de volgende stap. Vraag toestemming voor deze wijziging.",
            content: {
              saved: false,
              item: row,
              next_status: status,
              tracking: action.tracking ?? null,
            },
            totals: { saved: false },
          };
        }
        const receipt = await sellerTransition(db, owner, action);
        return {
          text: "De actuele bestelstatus is gecontroleerd.",
          content: { saved: true, item: receipt },
          totals: { saved: true },
        };
      },
      "Controleer de actuele status, vervoerder en verzendcode in het verkoopcentrum. De wijziging is niet bevestigd.",
    ),
});
