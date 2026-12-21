import { createFileRoute } from "@tanstack/react-router";
import { Register } from "@/components/merchant/register";
import { queryStock } from "@/components/merchant/display";

export const Route = createFileRoute("/_authenticated/seller/inventory")({
  ssr: false,
  validateSearch: queryStock,
  head: () => ({
    meta: [{ title: "Voorraad — BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Page,
});
function Page() {
  return <Register inventory initial={Route.useSearch().stock} />;
}
