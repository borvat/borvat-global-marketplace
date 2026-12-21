import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, ok, err } from "../supabase";
import { requireRole, logAudit } from "../context";
import { readLedger, salesReport } from "../../profitability/read-ledger";

export default defineTool({
  name: "analyze_sales",
  title: "Geboekte omzet per winkel",
  description:
    "Geregistreerde omzet en aantal unieke omzetorders per winkel, valuta en btw-behandeling in de gekozen periode. Boekingsdatum is geen bewijs van klantontvangst. Aantallen verkochte stuks, nettowinst en uitbetalingen zijn hier niet beschikbaar.",
  inputSchema: { days: z.number().int().min(1).max(365).optional() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ days = 30 }, ctx) => {
    if (!ctx.isAuthenticated()) return err("Niet ingelogd");
    try {
      const role = await requireRole(ctx, "seller", "admin");
      const owner = ctx.getUserId();
      if (!role || !owner?.trim()) return err("Alleen verkopers");
      if (!Number.isSafeInteger(days) || days < 1 || days > 365)
        return err("Kies 1 tot 365 dagen.");
      const now = Date.now();
      const fromIso = new Date(now - days * 86400000).toISOString();
      const toIso = new Date(now).toISOString();
      const rows = await readLedger(supabaseForUser(ctx), owner, { fromIso, toIso });
      if (
        !ctx.isAuthenticated() ||
        ctx.getUserId() !== owner ||
        (await requireRole(ctx, "seller", "admin")) !== role ||
        ctx.getUserId() !== owner
      )
        throw Error("account_changed");
      const groups = salesReport(rows);
      await logAudit(ctx, "analyze_sales", "success", { role, output: { groups: groups.length } });
      return ok(
        groups.length
          ? "Geboekte omzet per winkel, valuta en btw-behandeling. Nog niet verminderd met kosten of terugbetalingen."
          : "Geen bevestigde omzetboekingen in deze periode.",
        {
          period_days: days,
          from_utc: fromIso,
          until_utc: toIso,
          groups,
        },
      );
    } catch {
      await logAudit(ctx, "analyze_sales", "error", { error: "LEDGER_UNAVAILABLE" });
      return err("Geen volledig omzetoverzicht beschikbaar. Probeer het later opnieuw.");
    }
  },
});
