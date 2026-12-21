import { createFileRoute } from "@tanstack/react-router";
import { ProductForm } from "@/components/product-form";

export const Route = createFileRoute("/_authenticated/seller/products/new")({
  ssr: false,
  head: () => ({
    meta: [
      { name: "robots", content: "noindex" },
      { title: "Nieuw product — BORVAT" },
      { name: "description", content: "Voeg een nieuw product toe." },
      { property: "og:title", content: "Nieuw product — BORVAT" },
      { property: "og:description", content: "Start met verkopen." },
    ],
  }),
  component: () => <ProductForm />,
});
