import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { StoreDetails } from "@/components/merchant/stores";

export const Route = createFileRoute("/_authenticated/seller/stores/$storeId")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Winkelgegevens — BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Page,
});
function Page() {
  const id = Route.useParams().storeId;
  const child = useRouterState({
    select: (s) =>
      s.matches.some((m) => m.routeId === "/_authenticated/seller/stores/$storeId/listings"),
  });
  if (child) return <Outlet />;
  return <StoreDetails id={id} />;
}
