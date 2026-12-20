import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { sample } from "./sample.mjs";
import { state } from "./router.jsx";
import { Route as videos } from "@/routes/reels";
import { Route as editor } from "@/routes/_authenticated/seller.reels";
import { Route as seller } from "@/routes/seller.$id";
import { Route as product } from "@/routes/product.$id";
import { Route as cart } from "@/routes/cart";
import { Route as saved } from "@/routes/_authenticated/wishlist";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { TrustBadge } from "@/components/trust/trust-badge";
const routes = { videos, editor, seller, product, cart, saved };
const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
const root = createRoot(document.querySelector("#root"));
function Badge() {
  return (
    <main>
      <h1>Test</h1>
      <TrustBadge sellerId={state.id} />
    </main>
  );
}
function render(name, id = "p0", search = {}) {
  state.id = id;
  state.search = search;
  const Page = name === "badge" ? Badge : routes[name].component;
  const Content = <Page />;
  root.render(
    <QueryClientProvider client={client}>
      <SiteHeader />
      {["cart", "product", "saved"].includes(name) ? (
        <main>{Content}</main>
      ) : (
        Content
      )}
      <SiteFooter />
      <Toaster position="top-center" richColors />
    </QueryClientProvider>,
  );
}
window.fixture = { sample, render };
render("product");
