import { readMarket } from "@/lib/catalog/store-market";
import { browseLabels } from "@/lib/catalog/store-browse";
import { createFileRoute } from "@tanstack/react-router";
import { Browse } from "@/components/catalogue-browse";
import { criteria } from "@/lib/catalog/browse";

export const Route = createFileRoute("/search")({
  validateSearch: criteria,
  head: ({ match }) => {
    const ui = browseLabels[readMarket(match.search).language];
    return {
      meta: [
        { title: ui.title },
        {
          name: "description",
          content: ui.description,
        },
      ],
    };
  },
  component: SearchPage,
});
function SearchPage() {
  return <Browse filters={Route.useSearch()} />;
}
