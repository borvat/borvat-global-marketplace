import { useStoreMarket } from "./use-store-market";
import { useEffect } from "react";
import { useHydrated } from "@tanstack/react-router";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  browsePage,
  loadCategories,
  selectForCompare,
  type BrowseSearch,
  type Choice,
} from "@/lib/catalog/browse";
import { useVerifiedBuyer } from "./use-verified-buyer";

export function useCategories() {
  // Header and route hydrate in separate boundaries. A fast header request
  // can populate the shared cache before the route has attached to its HTML.
  const hydrated = useHydrated();
  const result = useQuery({
    enabled: hydrated,
    queryKey: ["public-categories"],
    queryFn: () => loadCategories(supabase),
    staleTime: 60_000,
    retry: false,
  });
  return hydrated
    ? result
    : {
        isPending: true as const,
        isSuccess: false as const,
        isError: false as const,
        data: undefined,
        refetch: result.refetch,
      };
}
export function usePage(filters: BrowseSearch, limit: 12 | 24 = 24, enabled = true) {
  return useQuery({
    queryKey: ["public-grid", filters, limit],
    queryFn: () => browsePage(supabase, filters, limit),
    gcTime: 0,
    retry: false,
    enabled: enabled && !filters.invalid,
  });
}

// Between page changes, retain only the public fields needed to identify
// a change. The router clears this in-memory cache on an account change.
// No URL tracking, local database or saved preference is involved.
export function useChoices() {
  const user = useVerifiedBuyer(),
    client = useQueryClient();
  const { country } = useStoreMarket();
  const scope = country + ":" + (user.phase === "ready" ? user.id : user.phase);
  const key = ["catalogue-compare", scope];
  useEffect(() => {
    client.removeQueries({
      queryKey: ["catalogue-compare"],
      predicate: (q) => q.queryKey[1] !== scope,
    });
  }, [scope, client]);
  const choices = useQuery<Choice[]>({
    queryKey: key,
    queryFn: skipToken,
    staleTime: Infinity,
    gcTime: 600_000,
  });
  const allowed = user.phase === "ready" || user.phase === "signedOut";
  const list = allowed ? (choices.data ?? []) : [];
  function toggle(item: Choice) {
    if (!allowed) return;
    client.setQueryData<Choice[]>(key, (old = []) => {
      if (old.length >= 3 && !old.some((c) => c.id === item.id)) return old;
      return selectForCompare(old, item);
    });
  }
  return { allowed, list, scope, toggle, clear: () => client.setQueryData<Choice[]>(key, []) };
}
export type Choices = ReturnType<typeof useChoices>;
