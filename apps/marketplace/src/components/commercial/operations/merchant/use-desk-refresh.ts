import { useEffect, useRef, useState } from "react";
import { isPagedStatement } from "../../../../lib/commercial/statement-pages";
import { fetchStatement } from "./statement-reader";
import type { OperatorOffer } from "../server-offers";
import { readStock, type StockData } from "../../../../lib/commercial/merchant-stock";
import { commerceApi } from "../../../../lib/commercial/server-adapter";
import {
  readDesk,
  type DeskData,
  type ShopSection,
} from "../../../../lib/commercial/merchant-desk";

/** The extended exercise checks a complete revision before reusing a view.
 * Only update visible stock, money or task views. Don't discard an in-progress
 * invoice choice, catalogue change or open order when a return comes in. */
export function useDeskRefresh(
  desk: DeskData | null,
  section: ShopSection,
  busy: boolean,
  update: (state: DeskData) => void,
  unavailable: (v: boolean) => void,
  offers: OperatorOffer[],
  updateStock: (value: StockData | null) => void,
) {
  const seller = desk?.summary.seller;
  const company = desk?.summary.company;
  const paged = isPagedStatement(desk);
  const previous = useRef(desk);
  useEffect(() => {
    previous.current = desk;
  }, [desk]);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    const warehousing = section === "picking" || section === "products";
    if (
      !seller ||
      !company ||
      busy ||
      !(warehousing || section === "payments" || section === "overview" || section === "orders")
    )
      return;
    let current = true,
      reading = false,
      changed = false;
    const controller = new AbortController();
    let timer: number | undefined;
    const refresh = async () => {
      window.clearTimeout(timer);
      if (!current || reading || document.visibilityState === "hidden") return;
      reading = true;
      let delay = 10000;
      try {
        if (warehousing) {
          const value = await commerceApi<unknown>("merchant-stock", undefined, controller.signal);
          if (current) updateStock(readStock(value, { seller, company }, offers));
          return;
        }
        const latest = paged
          ? await fetchStatement(seller, previous.current, controller.signal, () => {
              if (current) {
                changed = true;
                setChecking(true);
              }
            })
          : readDesk(
              await commerceApi<unknown>("merchant-desk", undefined, controller.signal),
              seller,
            );
        if (!current) return;
        if (latest.summary.company !== company) throw Error("MERCHANT_SCOPE_CHANGED");
        for (const entry of latest.summary.claims) {
          if (entry.status === "open" && entry.deadline !== null) {
            delay = Math.min(delay, Math.max(250, entry.deadline - latest.summary.asOf + 10));
          }
        }
        update(latest);
        unavailable(false);
      } catch {
        if (current) {
          if (warehousing) updateStock(null);
          else unavailable(true);
        }
      } finally {
        reading = false;
        if (current && changed) {
          changed = false;
          setChecking(false);
        }
        if (current) timer = window.setTimeout(refresh, delay);
      }
    };
    const show = () => void refresh();
    document.addEventListener("visibilitychange", show);
    window.addEventListener("focus", show);
    window.addEventListener("online", show);
    void refresh();
    return () => {
      current = false;
      controller.abort();
      if (changed) setChecking(false);
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", show);
      window.removeEventListener("focus", show);
      window.removeEventListener("online", show);
    };
  }, [seller, company, paged, section, busy, update, unavailable, offers, updateStock]);
  return checking;
}
