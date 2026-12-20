import { createFileRoute } from "@tanstack/react-router";
import { Browse } from "@/components/catalogue-browse";
import { criteria } from "@/lib/catalog/browse";

export const Route = createFileRoute("/c/$slug")({
  validateSearch: criteria,
  head: ({ params }) => ({
    meta: [
      { title: `${params.slug} · BORVAT` },
      {
        name: "description",
        content: `Bekijk en vergelijk artikelen in ${params.slug} op BORVAT.`,
      },
    ],
  }),
  component: CategoryPage,
});
function CategoryPage() {
  const { slug } = Route.useParams();
  return <Browse filters={Route.useSearch()} slug={slug} />;
}
