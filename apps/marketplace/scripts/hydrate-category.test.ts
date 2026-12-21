import assert from "node:assert/strict";
import test from "node:test";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useCategories } from "../src/hooks/use-public-catalogue";

function Title() {
  const categories = useCategories();
  return h(
    "h1",
    null,
    categories.isPending
      ? "Categorie"
      : categories.isError
        ? "Onbeschikbaar"
        : categories.data?.[0]?.name,
  );
}
test("a fast header cache does not change the first render of a slower category boundary", () => {
  const client = new QueryClient();
  const view = () => renderToString(h(QueryClientProvider, { client }, h(Title)));
  try {
    const original = view();
    assert.equal(original, "<h1>Categorie</h1>");
    // Model the header finishing first. The route still needs to attach to
    // the same server markup. No global cache clear or error suppression.
    client.setQueryData(["public-categories"], [{ id: "fixture", slug: "wonen", name: "Wonen" }]);
    assert.equal(view(), original);
    assert.equal(client.getQueryState(["public-categories"])?.status, "success");
  } finally {
    client.clear();
  }
});
