import { sellerRole } from "../seller-operations";
import { supabase } from "@/integrations/supabase/client";
import type { ProfitabilityLedgerEntry } from "./domain";
import { readLedger, type LedgerPeriod } from "./read-ledger";

export type ProfitabilityLoadResult =
  | { state: "ready"; entries: ProfitabilityLedgerEntry[] }
  | { state: "unavailable"; entries: [] };

export async function fetchOwnProfitabilityEntries(
  input: LedgerPeriod,
  expectedOwner: string,
): Promise<ProfitabilityLoadResult> {
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user || data.user.id !== expectedOwner)
      throw Error("ledger_owner_unverified");
    await sellerRole(supabase, expectedOwner);
    const entries = await readLedger(supabase, expectedOwner, input);
    await sellerRole(supabase, expectedOwner);
    const end = await supabase.auth.getUser();
    if (end.error || end.data.user?.id !== expectedOwner) throw Error("ledger_owner_changed");
    return { state: "ready", entries };
  } catch {
    return { state: "unavailable", entries: [] };
  }
}
