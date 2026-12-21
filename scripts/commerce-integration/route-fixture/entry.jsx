import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { sample } from "./sample.mjs";
import { state } from "./router.jsx";
import { Route as review } from "@/routes/_authenticated/review/seller-applications";
import { Route as home } from "@/routes/index";
import { Route as search } from "@/routes/search";
import { Route as category } from "@/routes/c.$slug";
import { browseSample } from "./browse.mjs";
import { Route as intake } from "@/routes/_authenticated/seller.onboarding";
import { Route as sell } from "@/routes/seller";
import { Route as videos } from "@/routes/reels";
import { Route as listed } from "@/routes/_authenticated/seller.products";
import { Route as editProduct } from "@/routes/_authenticated/seller.products.$id.edit";
import { Route as newProduct } from "@/routes/_authenticated/seller.products.new";
import { Route as suggestions } from "@/routes/_authenticated/seller.suggestions";
import { Route as editor } from "@/routes/_authenticated/seller.reels";
import { Route as seller } from "@/routes/seller.$id";
import { Route as product } from "@/routes/product.$id";
import { Route as cart } from "@/routes/cart";
import { Route as saved } from "@/routes/_authenticated/wishlist";
import { Route as orders } from "@/routes/_authenticated/orders";
import { Route as work } from "@/routes/_authenticated/seller.dashboard";
import { Route as incoming } from "@/routes/_authenticated/seller.orders";
import { Route as account } from "@/routes/account";
import { Route as guard } from "@/routes/_authenticated/route";
import { Route as auth } from "@/routes/auth";
import { Route as consent } from "@/routes/[.]lovable.oauth.consent";
import { managerSurface } from "@/lib/navigation-surfaces";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { TrustBadge } from "@/components/trust/trust-badge";
import { ProfitabilityDashboard } from "@/components/profitability/profitability-dashboard";
function Finance() {
  return (
    <div className="mx-auto max-w-4xl p-4">
      <h1 className="mb-4 text-2xl font-bold">Financiën</h1>
      <ProfitabilityDashboard />
    </div>
  );
}
const routes = {
  home,
  search,
  category,
  intake,
  review,
  sell,
  finance: { component: Finance },
  videos,
  suggestions,
  listed,
  editProduct,
  newProduct,
  editor,
  seller,
  product,
  cart,
  saved,
  orders,
  work,
  incoming,
  account,
  guard,
  auth,
  consent,
};
const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
const root = createRoot(document.querySelector("#root"));
function Badge() {
  return (
    <div>
      <h1>Test</h1>
      <TrustBadge sellerId={state.id} />
    </div>
  );
}
function render(name, id = "p0", search = {}) {
  state.id = id;
  state.routeId =
    routes[name]?.id ??
    (name === "finance" ? "/_authenticated/seller/finances" : "/");
  state.path = state.routeId
    .replace("/_authenticated/", "/")
    .replace(/\$\w+/g, () => id);
  const manager = managerSurface(state.path, state.routeId === "/seller/$id");
  state.guard = name === "guard";
  state.search = search;
  const Page = name === "badge" ? Badge : routes[name].component;
  const Content = <Page />;
  root.render(
    <QueryClientProvider client={client}>
      {!manager && <SiteHeader />}
      <main>{Content}</main>
      {!manager && <SiteFooter />}
      <Toaster position="top-center" richColors />
    </QueryClientProvider>,
  );
}
async function requestConsent() {
  const search = consent.validateSearch({ authorization_id: "test_req_123" });
  const context = await consent.beforeLoad({
    location: {
      searchStr: "?authorization_id=test_req_123",
      pathname: "/.lovable/oauth/consent",
    },
  });
  state.panel = await consent.loader({
    deps: consent.loaderDeps({ search }),
    context,
  });
  render("consent", undefined, search);
}
window.fixture = { sample, render, requestConsent };
if (window.browseTest) {
  browseSample(sample);
  render("home");
} else render("product");
