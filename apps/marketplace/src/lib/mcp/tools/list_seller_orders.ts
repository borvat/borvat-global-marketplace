import { defineTool } from "@lovable.dev/mcp-js";
import { queueFields, sellerQueue } from "../../seller-operations";
import { sellerAction } from "../seller-access";

export default defineTool({
  name: "list_seller_orders",
  title: "Mijn bestelregels",
  description:
    "Eigen bestelregels per 20 vanaf pagina 1. Filter op status, met maximaal één item_id, order_number (acht tekens of volledig) of volledige tracking_code. Een verzendstatus bewijst geen ontvangst of uitbetaling.",
  inputSchema: queueFields,
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: (input, ctx) =>
    sellerAction(ctx, "list_seller_orders", async ({ db, owner }) => {
      const page = await sellerQueue(db, owner, input);
      return {
        text: `Pagina ${page.page}, ${page.lines.length} van ${page.total} bestelregels.`,
        content: { page: page.page, total: page.total, items: page.lines, has_more: page.more },
        totals: { count: page.lines.length },
      };
    }),
});
