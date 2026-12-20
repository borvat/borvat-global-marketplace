import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, ok, err } from "../supabase";
import { requireRole, logAudit } from "../context";
import { priceScenario } from "../../../../../../packages/markets/price-scenario.mjs";

const cents = z.number().int().min(0).max(99999999);
const time = z.string().datetime({ offset: true });
const pct = (max: number) =>
  z
    .number()
    .min(0)
    .max(max)
    .refine((n) => /^\d+(?:\.\d{1,2})?$/.test(String(n)));
const bps = (n: number) => Math.round(n * 100); // already restricted to two places
const costFields = {
  purchase_cost_cents: cents.describe("Inkoop per verkoopeenheid, in eurocenten"),
  shipping_cost_cents: cents.describe("Verzending en verpakking per verkoopeenheid"),
  storage_cost_cents: cents.describe("Opslag per verkoopeenheid"),
  return_allowance_cents: cents.describe("Verwachte nettokosten van retouren per verkoopeenheid"),
  other_cost_cents: cents.describe("Overige kosten, inclusief reclame en vaste toeslagen"),
  marketplace_fee_pct: pct(50).describe("Procentuele commissie"),
  fee_base: z
    .enum(["gross", "net"])
    .describe("Commissie over verkoop incl. (gross) of excl. (net) btw"),
  vat_pct: pct(30).describe("Btw op de verkoopprijs"),
  minimum_margin_pct: pct(90).describe(
    "Gewenste bijdrage als percentage van de verkoopprijs excl. btw",
  ),
};
const required = z.object(costFields);
const fields = {
  product_id: z.string().uuid(),
  ...required.partial().shape,
  save_suggestion: z
    .boolean()
    .optional()
    .describe("Alleen na toestemming van de verkoper voor dit voorstel en de opslag van kosten"),
  expected_price_cents: cents.optional().describe("Voor opslag de eerder getoonde prijs"),
  expected_updated_at: time
    .optional()
    .describe("Voor opslag de eerder getoonde versie uit listing_updated_at"),
};
const responseError = "Controleer je openstaande voorstellen voordat je opnieuw probeert.";

export default defineTool({
  name: "recommend_price",
  title: "Prijs en verwachte marge per verkoopeenheid",
  description:
    "Voor één eigen product in EUR. Vul alle kosten per volledige verkoopeenheid in eurocenten in, na aftrek van verrekenbare btw. Vraag ontbrekende kosten en tarieven aan de verkoper, ook voor nul. Standaard alleen berekenen. Vraag aparte toestemming voor het bewaren van een voorstel met de kosten. Een prijs wijzigen kan alleen via het dashboard.",
  inputSchema: fields,
  annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    if (!ctx.isAuthenticated()) return err("Niet ingelogd");
    try {
      const role = await requireRole(ctx, "seller", "admin");
      const owner = ctx.getUserId();
      if (!role || !owner?.trim()) return err("Alleen verkopers");
      const parsed = z.object(fields).strict().safeParse(input);
      if (!parsed.success)
        return err(
          "Controleer de bedragen, grondslag en percentages. Gebruik maximaal twee decimalen voor percentages.",
        );
      const form = parsed.data;
      const costs = required.safeParse(form);
      if (!costs.success) {
        const missing = Object.keys(costFields).filter(
          (k) => form[k as keyof typeof costFields] === undefined,
        );
        await logAudit(ctx, "recommend_price", "denied", { role, input: { missing } });
        return {
          content: [
            {
              type: "text" as const,
              text:
                "Vraag deze gegevens aan de verkoper, ook als het antwoord nul is. " +
                missing.join(", "),
            },
          ],
          structuredContent: { missing_cost_data: missing },
          isError: true,
        };
      }
      const c = costs.data;
      const scenario = {
        purchaseCents: c.purchase_cost_cents,
        shippingCents: c.shipping_cost_cents,
        storageCents: c.storage_cost_cents,
        returnsCents: c.return_allowance_cents,
        otherCents: c.other_cost_cents,
        feeBase: c.fee_base,
        feeBps: bps(c.marketplace_fee_pct),
        vatBps: bps(c.vat_pct),
        targetBps: bps(c.minimum_margin_pct),
      };
      const db = supabaseForUser(ctx);
      const { data: product, error } = await db
        .from("products")
        .select("id,price_cents,seller_id,updated_at")
        .eq("id", form.product_id)
        .eq("seller_id", owner)
        .maybeSingle();
      if (
        error ||
        !product ||
        product.id !== form.product_id ||
        product.seller_id !== owner ||
        !time.safeParse(product.updated_at).success ||
        !cents.min(1).safeParse(product.price_cents).success
      )
        return err("Je product of de huidige prijs kon niet worden gecontroleerd.");
      if (
        form.save_suggestion &&
        (form.expected_price_cents !== product.price_cents ||
          form.expected_updated_at !== product.updated_at)
      )
        return err("Bereken opnieuw en bevestig het voorstel voor de huidige productversie.");
      const { current, minimum, reason } = priceScenario(scenario, product.price_cents);
      if (!minimum)
        return err(
          reason === "noCostBasis"
            ? "Zonder kosten is er geen bruikbare richtprijs."
            : "Het doel is met deze kosten en percentages niet haalbaar binnen de toegestane prijzen.",
        );
      const choice = current.meets ? current : minimum;
      let id: string | undefined;
      if (form.save_suggestion && !current.meets) {
        const { data: row, error: saveError } = await db
          .from("product_suggestions")
          .insert({
            seller_id: owner,
            product_id: product.id,
            suggestion_type: "price",
            current_value: { price_cents: current.priceCents, scenario, model: "pack-eur-v1" },
            suggested_value: {
              price_cents: choice.priceCents,
              price_floor_cents: minimum.priceCents,
            },
            reasoning:
              "Schatting per verkoopeenheid op basis van de opgegeven kosten en het margedoel. Controleer alle bedragen.",
            product_updated_at_at_suggestion: product.updated_at,
          })
          .select("id")
          .single();
        if (saveError || !z.string().uuid().safeParse(row?.id).success) return err(responseError);
        id = row.id;
      }
      await logAudit(ctx, "recommend_price", "success", { role, output: { saved: !!id } });
      const info = current.meets
        ? "De huidige prijs haalt je doel. Er is geen wijziging voorgesteld."
        : id
          ? "Het voorstel staat klaar ter beoordeling. Je prijs is ongewijzigd."
          : "Alleen een berekening. Vraag bevestiging voordat je een voorstel met kosten bewaart.";
      return ok(
        info +
          " Verkoop excl. btw naar beneden afgerond, commissie naar boven. Controleer de marge bij elke andere prijs. Dit is geen uitbetaling.",
        {
          product_id: form.product_id,
          listing_updated_at: product.updated_at,
          currency: "EUR",
          current_price_cents: current.priceCents,
          current_profit_cents: current.profitCents,
          current_margin_pct: current.marginBps === null ? null : current.marginBps / 100,
          price_floor_cents: minimum.priceCents,
          suggested_price_cents: choice.priceCents,
          estimated_profit_cents: choice.profitCents,
          estimated_fee_cents: choice.feeCents,
          estimated_vat_cents: choice.vatCents,
          estimated_margin_pct: choice.marginBps === null ? null : choice.marginBps / 100,
          assumptions: c,
          saved: !!id,
          ...(id ? { suggestion_id: id } : {}),
        },
      );
    } catch {
      await logAudit(ctx, "recommend_price", "error", { error: "PRICE_UNAVAILABLE" });
      return err("Berekening niet beschikbaar. " + responseError);
    }
  },
});
