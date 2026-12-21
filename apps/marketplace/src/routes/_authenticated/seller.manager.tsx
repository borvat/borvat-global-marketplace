import { createFileRoute } from "@tanstack/react-router";
import { Overview } from "@/components/merchant/overview";

export const Route = createFileRoute("/_authenticated/seller/manager")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Bedrijfsoverzicht — BORVAT" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: Overview,
});
