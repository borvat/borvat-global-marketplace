import { createFileRoute } from "@tanstack/react-router";
import { Shipping } from "@/components/merchant/shipping";

export const Route = createFileRoute("/_authenticated/seller/shipping")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Verzending — BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Shipping,
});
