import { createFileRoute } from "@tanstack/react-router";
import { SupportPortal } from "@/components/support/portal";

export const Route = createFileRoute("/_authenticated/support/inbox/merchants")({
  ssr: false,

  head: () => ({
    meta: [
      { title: "Vragen van winkels · BORVAT" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: Page,
});
function Page() {
  return <SupportPortal role="merchants" />;
}
