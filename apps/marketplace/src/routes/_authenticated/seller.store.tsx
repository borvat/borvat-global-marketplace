import { createFileRoute } from "@tanstack/react-router";
import { Profile } from "@/components/merchant/stores";

export const Route = createFileRoute("/_authenticated/seller/store")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Winkelprofiel — BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Profile,
});
