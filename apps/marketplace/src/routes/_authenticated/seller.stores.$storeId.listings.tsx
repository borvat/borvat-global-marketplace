import { createFileRoute } from "@tanstack/react-router";
import { ChannelList } from "@/components/merchant/channels";

export const Route = createFileRoute("/_authenticated/seller/stores/$storeId/listings")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Winkelaanbod — BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Page,
});
function Page() {
  return <ChannelList id={Route.useParams().storeId} />;
}
