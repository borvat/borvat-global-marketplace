import { readMarket } from "@/lib/catalog/store-market";
import { browseLabels } from "@/lib/catalog/store-browse";
import { createFileRoute } from "@tanstack/react-router";
import { Browse } from "@/components/catalogue-browse";
import { visible, criteria } from "@/lib/catalog/browse";

export const Route = createFileRoute("/c/$slug")({
  validateSearch: criteria,
  head: ({ match, params }) => {
    const ui = browseLabels[readMarket(match.search).language];
    const category = visible(params.slug, 100) ?? ui.category;
    return {
      meta: [
        { title: `${category} · BORVAT` },
        {
          name: "description",
          content: ui.categoryMeta.replace("{slug}", () => category),
        },
      ],
    };
  },
  component: CategoryPage,
});
function CategoryPage() {
  const { slug } = Route.useParams();
  return <Browse filters={Route.useSearch()} slug={slug} />;
}
