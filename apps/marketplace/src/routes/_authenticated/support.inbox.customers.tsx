import { createFileRoute } from "@tanstack/react-router";
import { SupportPortal } from "@/components/support/portal";

export const Route = createFileRoute("/_authenticated/support/inbox/customers")({
  ssr: false,

  head: () => ({
    meta: [{ title: "Klantvragen · BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Page,
});
function Page() {
  return <SupportPortal role="customers" />;
}
