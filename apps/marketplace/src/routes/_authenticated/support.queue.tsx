import { createFileRoute } from "@tanstack/react-router";
import { SupportPortal } from "@/components/support/portal";

export const Route = createFileRoute("/_authenticated/support/queue")({
  ssr: false,

  head: () => ({
    meta: [
      { title: "Vragen van klanten · BORVAT" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: Page,
});
function Page() {
  return <SupportPortal role="customers" />;
}
