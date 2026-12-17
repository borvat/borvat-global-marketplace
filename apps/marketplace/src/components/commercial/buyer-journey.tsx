import { useShoppingLists } from "./shop/use-shopping-lists";
import { useSiteTools } from "./shop/use-site-tools";
import { StudioView } from "./shop/studio-view";
import { studioStories } from "../../lib/commercial/studio";
import { ListView } from "./shop/list-view";
import { publicFeedback } from "../../../../../packages/markets/reviews.mjs";
import { giftIds } from "./shop/demo-media";
import { LocalLink } from "./shop/local-link";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { CommercialDemoAdapter } from "../../lib/commercial/demo-adapter";
import {
  buyerHref,
  buyerLocation,
  projectCatalog,
  readDemoCatalog,
  type CatalogReader,
} from "../../lib/commercial/buyer-discovery";
import {
  browserBuyerNavigation,
  type BuyerNavigation,
} from "../../lib/commercial/buyer-navigation";
import { CommercialWorkspace } from "./workspace";
import {
  NavigationContext,
  ShopContext,
  useShop,
  type LoadState,
  type ShopValue,
} from "./shop/shop-context";
import { BuyerRecalls } from "./shop/buyer-recalls";
import { ShopFooter, ShopHeader } from "./shop/shop-header";
import { DiscoveryView } from "./shop/discovery-view";
import { ProductView } from "./shop/product-view";
import { CartView } from "./shop/cart-view";
import { CheckoutView } from "./shop/checkout-view";
import { ConfirmationView, OrdersView } from "./shop/order-views";
import { useShopPreferences } from "./shop/preferences";
import { soldIn } from "../../lib/commercial/product-listing";
import { CONNECTED_TEST_COMMERCE } from "../../lib/commercial/runtime-mode";
import { ServerOrders, ServerWorkspace } from "./server-workspace";
import { BuyerSessionBoundary } from "./shop/buyer-session";
import { useBuyerAnswers } from "./shop/use-buyer-answers";
import { CountryContext, ShopLanguageContext, useShopCopy, useShopText } from "./shop/i18n";

type BuyerJourneyProps = {
  adapter: CommercialDemoAdapter;
  readCatalog?: CatalogReader;
  navigation?: BuyerNavigation;
  manageDocument?: boolean;
  initialProduct?: ReactNode;
};
const failingReader: CatalogReader = () => Promise.reject(new Error("Simulated catalog error"));

export function BuyerJourney({ navigation = browserBuyerNavigation, ...props }: BuyerJourneyProps) {
  const href = useSyncExternalStore(
    navigation.subscribe,
    navigation.getSnapshot,
    navigation.getServerSnapshot,
  );
  const { country, language, path } = buyerLocation(href);
  const page = <BuyerJourneyView navigation={navigation} {...props} />;
  return (
    <ShopLanguageContext.Provider value={language}>
      <CountryContext.Provider value={country}>
        <NavigationContext.Provider value={navigation}>
          {CONNECTED_TEST_COMMERCE && path !== "/workbench" ? (
            <BuyerSessionBoundary>{page}</BuyerSessionBoundary>
          ) : (
            page
          )}
        </NavigationContext.Provider>
      </CountryContext.Provider>
    </ShopLanguageContext.Provider>
  );
}

// The router remounts this view for each destination. Track focus per request/tab adapter.
const lastPage = new WeakMap<CommercialDemoAdapter, string>();

function ShopRoute({ path }: { path: string }) {
  const nl = useShopText(),
    copy = useShopCopy();
  const { snapshot, link, route } = useShop();
  const studio = route.studio && path === "/discover";
  if (
    CONNECTED_TEST_COMMERCE &&
    (studio ||
      route.lists ||
      path === "/requests" ||
      path === "/afrekenen" ||
      path.startsWith("/bestelling/"))
  ) {
    if (!snapshot.restored) return <p role="status">{nl.loading}</p>;
    if (snapshot.operator)
      return (
        <section
          className="my-12 max-w-xl space-y-4 rounded-xl border p-5"
          data-testid="staff-shopping-info"
        >
          <h1 tabIndex={-1} className="text-xl font-bold">
            {studio ? "BORVAT Studio" : route.lists ? copy("Mijn lijstjes") : nl.orders}
          </h1>
          <p>
            {copy(
              "Je gebruikt de werkruimte. Open de winkel in een apart browserprofiel voor een testbestelling.",
            )}
          </p>
          <LocalLink className="bv-link" href={link("/workbench")}>
            {copy("Naar de werkruimte")}
          </LocalLink>
        </section>
      );
  }
  if (route.lists) return <ListView />;
  if (studio) return <StudioView />;
  if (path === "/" || path === "/discover") return <DiscoveryView />;
  if (path.startsWith("/product/")) return <ProductView />;
  if (path === "/cart") return <CartView />;
  if (path === "/afrekenen") return <CheckoutView />;
  if (path.startsWith("/bestelling/"))
    return CONNECTED_TEST_COMMERCE ? (
      <ServerOrders key={path} orderId={path.slice(12)} />
    ) : (
      <ConfirmationView />
    );
  if (path === "/requests") return CONNECTED_TEST_COMMERCE ? <ServerOrders /> : <OrdersView />;
  return (
    <h1 tabIndex={-1} className="text-2xl font-bold">
      {nl.pageNotFound}
    </h1>
  );
}

function BuyerJourneyView({
  adapter,
  initialProduct,
  navigation = browserBuyerNavigation,
  readCatalog = readDemoCatalog,
  manageDocument = true,
}: BuyerJourneyProps) {
  const nl = useShopText(),
    copy = useShopCopy();
  const href = useSyncExternalStore(
    navigation.subscribe,
    navigation.getSnapshot,
    navigation.getServerSnapshot,
  );
  const route = buyerLocation(href);
  const snapshot = useSyncExternalStore(
    adapter.subscribe,
    adapter.getSnapshot,
    adapter.getServerSnapshot,
  );
  const [asyncLoad, setLoad] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const reader = route.simulateCatalogError && attempt === 0 ? failingReader : readCatalog;
  // Public synthetic products are known at render time. Keep private browser state out
  // of SSR, and never substitute fixture products for the connected service's result.
  const instant = useMemo<LoadState | null>(() => {
    if (
      CONNECTED_TEST_COMMERCE ||
      snapshot.mode !== "synthetic-memory-only" ||
      reader !== readDemoCatalog
    )
      return null;
    try {
      return { status: "ready", catalog: projectCatalog(snapshot) };
    } catch {
      return { status: "error" };
    }
  }, [reader, snapshot]);
  const load = instant ?? asyncLoad;
  useEffect(() => {
    if (instant) return;
    const controller = new AbortController();
    setLoad((previous) => (previous.status === "ready" ? previous : { status: "loading" }));
    Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) throw new Error("Catalog read cancelled");
        return reader(snapshot, controller.signal);
      })
      .then((catalog) => {
        if (!controller.signal.aborted) setLoad({ status: "ready", catalog });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoad({ status: "error" });
      });
    return () => controller.abort();
  }, [snapshot, reader, attempt, instant]);
  const catalog = load.status === "ready" ? load.catalog : { offers: [], skus: [], products: [] };
  const pageProduct = catalog.products.find(
    (product) =>
      product.id === route.productId &&
      catalog.offers.some(
        (offer) => offer.productId === product.id && soldIn(offer, route.country),
      ),
  );
  const preferences = useShopPreferences(adapter, pageProduct?.id ?? null);
  const shoppingLists = useShoppingLists(
    !!snapshot.restored && !snapshot.operator && route.path !== "/workbench",
  );
  const stories = useMemo(
    () => (load.status === "ready" ? studioStories(snapshot, route.country, load.catalog) : []),
    [load, snapshot, route.country],
  );
  const title = pageProduct
    ? copy(pageProduct.title)
    : route.path === "/cart"
      ? nl.cart
      : route.path === "/afrekenen"
        ? nl.checkoutTitle
        : route.path === "/requests"
          ? nl.orders
          : route.orderId
            ? copy("Bestelling")
            : route.path === "/workbench"
              ? nl.workbench
              : route.assistant
                ? "BORVAT Kompas"
                : route.lists
                  ? copy("Mijn lijstjes")
                  : route.studio
                    ? copy(
                        stories.find((s) => s.id === (route.scene ?? stories[0]?.id))?.title ??
                          "BORVAT Studio",
                      )
                    : route.gifts
                      ? copy("Cadeauvinder")
                      : route.saved
                        ? copy("Favorieten")
                        : route.query ||
                          copy(route.category === "Alles" ? "Alle producten" : route.category);
  // Commit document language and direction before either focus or the first painted frame.
  useLayoutEffect(() => {
    if (manageDocument)
      document.title = route.path === "/" ? "BORVAT · Marketplace" : title + " · BORVAT";
    document.documentElement.lang = route.locale;
    document.documentElement.dir = route.language === "ar" ? "rtl" : "ltr";
  }, [route.path, route.locale, route.language, manageDocument, title]);
  useLayoutEffect(() => {
    const previous = lastPage.get(adapter);
    if (!previous) {
      lastPage.set(adapter, route.path);
      return;
    }
    if (previous === route.path) return;
    const heading = document.querySelector<HTMLElement>(
      "#buyer-main h1, [data-borvat-workbench] h1",
    );
    if (!heading) return;
    lastPage.set(adapter, route.path);
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [adapter, route.path, load.status, snapshot.restored, pageProduct?.id]);
  const link = (path: string, changes: Record<string, string | null> = {}) =>
    buyerHref(path, href, changes);
  const reviews = useMemo(
    () => snapshot.publicFeedback ?? publicFeedback(snapshot.feedback ?? []),
    [snapshot.publicFeedback, snapshot.feedback],
  );
  const showCampaign =
    (!CONNECTED_TEST_COMMERCE || !!snapshot.collections) &&
    snapshot.offers.some(
      (o) => giftIds.includes(o.productId) && soldIn(o, route.country) && o.availabilityExample > 0,
    );
  const answers = useBuyerAnswers(
    !!snapshot.restored && !snapshot.operator && !snapshot.connectionError,
    route.path,
  );
  const value: ShopValue = {
    siteTools: useSiteTools({ snapshot, catalog, route, load }),
    answers,
    showCampaign,
    stories,
    reviews,
    adapter,
    preferences,
    shoppingLists,
    snapshot,
    catalog,
    load,
    retry: () => setAttempt((n) => n + 1),
    route,
    link,
    navigate: navigation.navigate,
  };
  if (route.path === "/workbench")
    return (
      <ShopContext.Provider value={value}>
        <div
          className="bv"
          data-borvat-workbench
          lang={route.locale}
          dir={route.language === "ar" ? "rtl" : "ltr"}
        >
          {CONNECTED_TEST_COMMERCE ? (
            <>
              {snapshot.serverSessionReady || snapshot.restored ? (
                <ServerWorkspace />
              ) : (
                <main className="bv-shell" role="main">
                  <p role="status">{nl.loading}</p>
                </main>
              )}
              <div className="bv-shell pb-8">
                <LocalLink href={link("/")}>{nl.backToShop}</LocalLink>
              </div>
            </>
          ) : (
            <CommercialWorkspace adapter={adapter} initialView="Verkoper" />
          )}
        </div>
      </ShopContext.Provider>
    );
  return (
    <ShopContext.Provider value={value}>
      <div
        lang={route.locale}
        dir={route.language === "ar" ? "rtl" : "ltr"}
        className="bv flex min-h-screen min-w-0 flex-col bg-background text-foreground"
      >
        <a
          href="#buyer-main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[60] focus:rounded focus:bg-background focus:p-3"
        >
          {nl.skipLink}
        </a>
        <ShopHeader />
        <main
          id="buyer-main"
          tabIndex={-1}
          className="bv-shell bv-main flex-1 outline-none [&_h1:focus]:outline-none"
        >
          {CONNECTED_TEST_COMMERCE && <BuyerRecalls />}
          {snapshot.connectionError && (
            <div role="alert" className="mb-4 rounded-lg border border-destructive p-4 text-sm">
              {copy(
                "De testserver of voorraad is niet bereikbaar. Controleer je bestellingen voordat je opnieuw probeert.",
              )}{" "}
              <button className="underline" onClick={() => void adapter.refresh?.()}>
                {nl.retry}
              </button>
            </div>
          )}
          {snapshot.deliveryReset && (
            <p role="alert" data-testid="delivery-reset" className="bv-notice mb-4">
              {copy(
                "De opgeslagen testtarieven konden niet worden gelezen. Controleer de standaardkosten en bestelwijze opnieuw.",
              )}
            </p>
          )}
          {snapshot.storageStatus === "unavailable" && (
            <p role="alert" className="mb-4 rounded-lg border border-destructive p-3 text-sm">
              {copy(
                "Browseropslag is niet beschikbaar of opslaan is mislukt. Nieuwe testbestellingen worden niet bevestigd.",
              )}
            </p>
          )}
          {preferences.temporary && (
            <p role="status">{copy("Opslag is niet beschikbaar. Je favorieten zijn tijdelijk.")}</p>
          )}
          {snapshot.recoveredOrder && snapshot.recoveredOrder !== route.orderId && (
            <div role="status" className="bv-notice mb-4" data-testid="recovered-order">
              {copy(
                "Je eerdere bestelling is teruggevonden. Controleer je mandje. Er is geen tweede bestelling geplaatst.",
              )}{" "}
              <LocalLink href={link("/bestelling/" + snapshot.recoveredOrder)}>
                {copy("Bestelling bekijken")}
              </LocalLink>
            </div>
          )}
          {CONNECTED_TEST_COMMERCE && !snapshot.restored ? (
            initialProduct && route.productId && !snapshot.connectionError ? (
              initialProduct
            ) : (
              <p role="status">{nl.loading}</p>
            )
          ) : (
            <ShopRoute path={route.path} />
          )}
        </main>
        <ShopFooter />
      </div>
    </ShopContext.Provider>
  );
}
