import type { ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import type { CatalogueClient } from "../catalog/seller-fields";
import { err, ok, supabaseForUser } from "./supabase";
import { logAudit, requireRole } from "./context";

export type SellerSession = { db: CatalogueClient; owner: string };
export type ToolAnswer = {
  text: string;
  content: Record<string, unknown>;
  totals: { count?: number; saved?: boolean };
};

// The token and principal come from the verified request, never from tool
// input. Keep the original user-scoped client for all marketplace operations.
export async function sellerAction(
  ctx: ToolContext,
  name: string,
  task: (scope: SellerSession) => Promise<ToolAnswer>,
  failure = "Het overzicht kon niet worden gecontroleerd. Vernieuw de gegevens en probeer het opnieuw.",
) {
  if (!ctx.isAuthenticated()) return err("Niet ingelogd");
  try {
    const owner = ctx.getUserId();
    if (!z.uuid().safeParse(owner).success || !owner || !ctx.getToken()?.trim())
      return err("Niet ingelogd");
    const role = await requireRole(ctx, "seller", "admin");
    if (!role || ctx.getUserId() !== owner) return err("Alleen voor de ingelogde verkoper.");
    const result = await task({ db: supabaseForUser(ctx), owner });
    if (ctx.getUserId() !== owner || !ctx.isAuthenticated()) throw Error("changed");
    await logAudit(ctx, name, "success", { role, output: result.totals });
    return ok(result.text, result.content);
  } catch {
    await logAudit(ctx, name, "error", { error: "SELLER_ACTION_UNCONFIRMED" });
    return err(failure);
  }
}
