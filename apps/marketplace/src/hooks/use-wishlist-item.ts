import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { setWishlist } from "@/lib/catalog/basket-actions";
import { announceBasketChange, useVerifiedBuyer } from "./use-verified-buyer";

type Waiting = {
  product: string;
  resolve: (value: boolean) => void;
  reject: (reason: Error) => void;
};
const queues = new Map<string, Waiting[]>();
// Only the currently mounted cards are requested. Never share one query
// across accounts or rely on a response body from an HTTP HEAD request.
async function flush(user: string) {
  const group = queues.get(user) ?? [];
  queues.delete(user);
  const ids = [...new Set(group.map((row) => row.product))];
  for (let i = 0; i < ids.length; i += 40) {
    const part = ids.slice(i, i + 40);
    const waiting = group.filter((r) => part.includes(r.product));
    try {
      const { data, error } = await supabase
        .from("wishlist_items")
        .select("product_id")
        .eq("user_id", user)
        .in("product_id", part);
      if (error || !data) throw Error("unavailable");
      const saved = new Set(data.map((row) => row.product_id));
      for (const request of waiting) request.resolve(saved.has(request.product));
    } catch {
      for (const request of waiting) request.reject(Error("wishlist_unavailable"));
    }
  }
}
function savedItem(user: string, product: string) {
  return new Promise<boolean>((resolve, reject) => {
    const group = queues.get(user);
    const item = { product, resolve, reject };
    if (group) {
      group.push(item);
      return;
    }
    queues.set(user, [item]);
    queueMicrotask(() => void flush(user));
  });
}
export function useWishlistItem(id: string, enabled = true) {
  const buyer = useVerifiedBuyer();
  const client = useQueryClient();
  const active = enabled && !!buyer.id;
  const key = ["saved-item", buyer.id, id] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: () => savedItem(buyer.id!, id),
    enabled: active,
    retry: false,
    staleTime: 15000,
    gcTime: 0,
  });
  const [working, setWorking] = useState(false);
  const writing = useRef(false);
  const revision = useRef(0);
  useEffect(() => {
    const version = ++revision.current;
    return () => {
      revision.current = version + 1;
    };
  }, [id, buyer.id]);
  const saved = active && query.data === true;
  const waiting = working || buyer.phase === "loading" || (active && query.isFetching);
  async function toggle() {
    if (!enabled || waiting || writing.current) return;
    if (!buyer.id) {
      toast.info(
        buyer.phase === "signedOut"
          ? "Log in om je verlanglijstje te gebruiken."
          : "Je account kon niet worden gecontroleerd.",
      );
      return;
    }
    if (query.isError || query.data === undefined) {
      toast.info("Je verlanglijstje wordt opnieuw gecontroleerd.");
      void query.refetch();
      return;
    }
    const action = revision.current;
    writing.current = true;
    setWorking(true);
    try {
      await setWishlist(supabase, buyer.id, id, !saved);
      announceBasketChange();
      if (action !== revision.current) return;
      await client.cancelQueries({ queryKey: key, exact: true });
      if (action !== revision.current) return;
      client.setQueryData(key, !saved);
      toast.success(
        saved ? "Verwijderd uit je verlanglijstje." : "Toegevoegd aan je verlanglijstje.",
      );
    } catch {
      if (action === revision.current) {
        toast.error(
          "De wijziging kon niet worden bevestigd. Je verlanglijstje wordt opnieuw gecontroleerd.",
        );
        void query.refetch();
      }
    } finally {
      writing.current = false;
      setWorking(false);
    }
  }
  const label =
    active && query.isError
      ? "Verlanglijstje opnieuw controleren"
      : saved
        ? "Verwijder uit verlanglijstje"
        : "Voeg toe aan verlanglijstje";
  return { saved, waiting, toggle, label };
}
