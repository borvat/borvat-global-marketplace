import { createFileRoute } from "@tanstack/react-router";
import { ChannelDetail } from "@/components/merchant/channels";

export const Route = createFileRoute("/_authenticated/seller/listings/$listingId")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Aanbodgegevens — BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Page,
});
function Page() {
  return <ChannelDetail id={Route.useParams().listingId} />;
}
