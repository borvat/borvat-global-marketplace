/** File-only host. All business state and screens come from the normal isolated shop. */
import { offlineValidatorConfig } from "./portable-schema";
import { createRoot } from "react-dom/client";
import { BuyerJourney } from "../src/components/commercial/buyer-journey";
import { createCommercialDemoAdapter } from "../src/lib/commercial/demo-adapter";
import { browserTestStorage } from "../src/lib/commercial/test-storage";
import {
  createHostBuyerNavigation,
  type BuyerNavigation,
} from "../src/lib/commercial/buyer-navigation";
import "../src/styles.css";

if (!offlineValidatorConfig.jitless) throw new Error("Offline schema configuration missing.");
const anchorHref = (href: string) => "#" + href;
const getLocation = () => (location.hash.startsWith("#/") ? location.hash.slice(1) : "/");
const navigation: BuyerNavigation = {
  ...createHostBuyerNavigation({
    initialLocation: "/",
    getLocation,
    subscribe(listener) {
      window.addEventListener("hashchange", listener);
      window.addEventListener("popstate", listener);
      return () => {
        window.removeEventListener("hashchange", listener);
        window.removeEventListener("popstate", listener);
      };
    },
    navigate(href, { replace }) {
      history[replace ? "replaceState" : "pushState"](null, "", anchorHref(href));
      window.dispatchEvent(new PopStateEvent("popstate"));
    },
  }),
  anchorHref,
};
// Preserve the current file route when using skip links inside the page.
document.addEventListener("click", (event) => {
  if (event.defaultPrevented || !(event.target instanceof Element)) return;
  const value = event.target.closest("a")?.getAttribute("href");
  if (!value?.startsWith("#") || value.startsWith("#/")) return;
  const target = document.getElementById(value.slice(1));
  if (!target) return;
  event.preventDefault();
  target.focus({ preventScroll: true });
  target.scrollIntoView();
});

const adapter = createCommercialDemoAdapter();
adapter.restore(browserTestStorage());
createRoot(document.getElementById("shop")!).render(
  <BuyerJourney adapter={adapter} navigation={navigation} />,
);
