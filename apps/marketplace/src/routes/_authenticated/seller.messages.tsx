import { createFileRoute } from "@tanstack/react-router";
import { SupportPortal } from "@/components/support/portal";

export const Route = createFileRoute("/_authenticated/seller/messages")({
  ssr: false,

  head: () => ({
    meta: [
      { title: "Berichten met BORVAT · BORVAT" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: Page,
});
function Page() {
  return <SupportPortal role="merchant" />;
}
