import { createFileRoute } from "@tanstack/react-router";
import { Register } from "@/components/merchant/register";

export const Route = createFileRoute("/_authenticated/seller/catalog")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Catalogus — BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Register,
});
