import { createFileRoute } from "@tanstack/react-router";
import { SupportPortal } from "@/components/support/portal";
import { supportRoute } from "@/lib/support/contract";
export const Route = createFileRoute("/_authenticated/account/support/")({
  ssr: false,
  validateSearch: supportRoute,
  head: () => ({
    meta: [
      { title: "Hulp bij je aankoop · BORVAT" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: Page,
});
function Page() {
  const start = Route.useSearch();
  return <SupportPortal role="buyer" start={start} />;
}
