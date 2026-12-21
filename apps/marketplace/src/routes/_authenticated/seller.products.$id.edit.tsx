import { createFileRoute } from "@tanstack/react-router";
import { ProductForm } from "@/components/product-form";

export const Route = createFileRoute("/_authenticated/seller/products/$id/edit")({
  ssr: false,
  head: () => ({
    meta: [
      { name: "robots", content: "noindex" },
      { title: "Product bewerken — BORVAT" },
      { name: "description", content: "Bewerk je product." },
      { property: "og:title", content: "Product bewerken — BORVAT" },
      { property: "og:description", content: "Werk je aanbod bij." },
    ],
  }),
  component: EditProductPage,
});

function EditProductPage() {
  const { id } = Route.useParams();
  return <ProductForm productId={id} />;
}
