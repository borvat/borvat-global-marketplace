import { readMarket } from "@/lib/catalog/store-market";
import { navigation } from "@/lib/catalog/store-navigation";
import { createFileRoute } from "@tanstack/react-router";
import { SupportPortal } from "@/components/support/portal";

export const Route = createFileRoute("/_authenticated/account/support/$conversationId")({
  ssr: false,

  head: ({ match }) => ({
    meta: [
      { title: navigation[readMarket(match.search).language].conversation + " · BORVAT" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: Page,
});
function Page() {
  const { conversationId } = Route.useParams();
  return <SupportPortal role="buyer" ticket={conversationId} />;
}
