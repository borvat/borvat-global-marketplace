import { skipToken, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { readCart } from "@/lib/catalog/buyer-lists";

// The cart and its icon must agree during a failed read and after retry.
// No full basket is fetched by the icon on unrelated routes.
export function useBuyerBasket(owner: string | null) {
  const result = useQuery({
    queryKey: ["buyer-basket", owner],
    queryFn: owner ? () => readCart(supabase, owner) : skipToken,
    gcTime: 0,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  return {
    cart: owner && !result.isFetching && result.isSuccess ? result.data : null,
    failed: result.isError && !result.isFetching,
    retry: result.refetch,
  };
}
