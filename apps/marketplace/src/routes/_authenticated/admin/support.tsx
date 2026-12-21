import { createFileRoute } from "@tanstack/react-router";
import { SupportPortal } from "@/components/support/portal";

export const Route = createFileRoute("/_authenticated/admin/support")({
  ssr: false,

  head: () => ({
    meta: [{ title: "Klantenservice · BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Page,
});
function Page() {
  return <SupportPortal role="customers" />;
}
