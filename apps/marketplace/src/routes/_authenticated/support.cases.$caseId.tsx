import { createFileRoute } from "@tanstack/react-router";
import { SupportPortal } from "@/components/support/portal";

export const Route = createFileRoute("/_authenticated/support/cases/$caseId")({
  ssr: false,

  head: () => ({
    meta: [{ title: "Vraag bekijken · BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Page,
});
function Page() {
  const { caseId } = Route.useParams();
  return <SupportPortal role="customers" ticket={caseId} />;
}
