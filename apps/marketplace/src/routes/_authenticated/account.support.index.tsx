import { readMarket } from "@/lib/catalog/store-market";
import { navigation } from "@/lib/catalog/store-navigation";
import { createFileRoute } from "@tanstack/react-router";
import { SupportPortal } from "@/components/support/portal";
import { buyerHelpSearch } from "@/lib/support/buyer-route";
export const Route = createFileRoute("/_authenticated/account/support/")({
  ssr: false,
  validateSearch: buyerHelpSearch,
  head: ({ match }) => ({
    meta: [
      { title: navigation[readMarket(match.search).language].help + " · BORVAT" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: Page,
});
function Page() {
  const start = Route.useSearch();
  return <SupportPortal role="buyer" start={start} />;
}
