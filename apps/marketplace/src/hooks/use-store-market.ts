import { useRouterState } from "@tanstack/react-router";
import { useMemo } from "react";
import { readMarket } from "@/lib/catalog/store-market";
export function useStoreMarket() {
  const search = useRouterState({ select: (state) => state.location.search });
  return useMemo(() => readMarket(search), [search]);
}
