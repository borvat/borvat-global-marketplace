import { createFileRoute } from "@tanstack/react-router";
import { Browse } from "@/components/catalogue-browse";
import { criteria } from "@/lib/catalog/browse";

export const Route = createFileRoute("/search")({
  validateSearch: criteria,
  head: () => ({
    meta: [
      { title: "Artikelen zoeken en vergelijken · BORVAT" },
      {
        name: "description",
        content: "Zoek op naam, filter op prijs of voorraad en vergelijk artikelen op BORVAT.",
      },
    ],
  }),
  component: SearchPage,
});
function SearchPage() {
  return <Browse filters={Route.useSearch()} />;
}
