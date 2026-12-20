import { createFileRoute } from "@tanstack/react-router";
import { SupportPortal } from "@/components/support/portal";

export const Route = createFileRoute("/_authenticated/account/support/$conversationId")({
  ssr: false,

  head: () => ({
    meta: [{ title: "Mijn gesprek · BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Page,
});
function Page() {
  const { conversationId } = Route.useParams();
  return <SupportPortal role="buyer" ticket={conversationId} />;
}
