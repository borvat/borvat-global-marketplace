import { createFileRoute } from "@tanstack/react-router";
import { SellerApplicationsPanel } from "@/components/review/seller-applications-panel";

export const Route = createFileRoute("/_authenticated/review/seller-applications")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Verkopersaanvragen beoordelen — BORVAT" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: SellerApplicationsPanel,
});
