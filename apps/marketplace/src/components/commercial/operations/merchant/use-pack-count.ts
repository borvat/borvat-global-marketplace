import { useState, useEffect } from "react";
import { identifyPick, type PickRows } from "../../../../lib/commercial/merchant-stock";
type Row = PickRows[number];
type Counts = {
  scope: string;
  count: Map<string, number>;
  restart?: boolean;
  problem?: "scanFull" | "scanWrong";
  last?: string;
};
const empty = (scope: string): Counts => ({ scope, count: new Map() });

/** A transient visual check only. No warehouse calls, no stock change and
 * no confirmation of a pick or shipment. A changed allocation forces a reset. */
export function usePackCount(scope: string, rows: PickRows) {
  const [session, set] = useState(() => empty(scope));
  const restart = !!session.restart || (session.scope !== scope && session.count.size > 0);
  useEffect(() => {
    set((old) =>
      old.scope === scope ? old : { ...empty(scope), restart: old.restart || old.count.size > 0 },
    );
  }, [scope]);
  const bump = (row: Row | null, direction: 1 | -1) => {
    set((old) => {
      if (old.restart || old.scope !== scope) return old;
      if (!row) return { ...old, problem: "scanWrong" };
      const { offer, sku } = row.item;
      const count = new Map(old.count);
      const n = (count.get(offer) ?? 0) + direction;
      if (n > row.packs) return { ...old, problem: "scanFull" };
      if (n <= 0) count.delete(offer);
      else count.set(offer, n);
      return { scope, count, last: sku };
    });
  };
  const n = (row: Row) => (restart ? 0 : (session.count.get(row.item.offer) ?? 0));
  return {
    restart,
    n,
    bump,
    last: session.last,
    problem: session.problem,
    scan: (s: string) => bump(identifyPick(s, rows), 1),
    reset: () => set(empty(scope)),
  };
}
