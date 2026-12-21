import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { Stores } from "@/components/merchant/stores";

export const Route = createFileRoute("/_authenticated/seller/stores")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Alle winkels — BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Page,
});
function Page() {
  const child = useRouterState({
    select: (s) => s.matches.some((m) => m.routeId === "/_authenticated/seller/stores/$storeId"),
  });
  if (child) return <Outlet />;
  return <Stores />;
}
