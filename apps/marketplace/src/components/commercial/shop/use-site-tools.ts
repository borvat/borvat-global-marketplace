import { useEffect, useState } from "react";
import type { ShopValue } from "./shop-context";
import { registerShopTools, siteToolContext } from "../../../lib/commercial/shop-site-tools";
import { createCommercialDemoAdapter } from "../../../lib/commercial/demo-adapter";
import { anonymousCatalog } from "../../../lib/commercial/public-assistant-catalog";
import { CONNECTED_TEST_COMMERCE } from "../../../lib/commercial/runtime-mode";
import { groundShoppingCatalogue } from "../../../lib/commercial/shopping-assistant";
import { fetchInventorySnapshots } from "../../../lib/inventory/repository";
const seed = createCommercialDemoAdapter().getServerSnapshot();
export const shoppingReference = { products: seed.products, offers: seed.offers };
const key = "borvat:site-tools:disabled";
type Status = "unavailable" | "active" | "off" | "blocked";
export type SiteState = { status: Status; toggle: () => void };

let tabOff = false;
function disabled() {
  try {
    return tabOff || sessionStorage.getItem(key) === "1";
  } catch {
    return tabOff;
  }
}
export function useSiteTools({
  snapshot,
  catalog,
  route,
  load,
}: Pick<ShopValue, "snapshot" | "catalog" | "route" | "load">): SiteState {
  const [attempt, change] = useState(0);
  const [status, indicate] = useState<Status>("unavailable");
  const { country, language, path } = route;
  const { productSheets, checkoutPolicy } = snapshot;
  const ready =
    !!snapshot.restored &&
    !snapshot.operator &&
    !snapshot.connectionError &&
    load.status === "ready" &&
    !route.studio &&
    !route.lists &&
    !route.saved &&
    !route.gifts &&
    (path === "/" ||
      path === "/discover" ||
      (!!route.productId && catalog.products.some((p) => p.id === route.productId)));
  useEffect(() => {
    const api = ready ? siteToolContext() : undefined;
    if (!api) {
      indicate("unavailable");
      return;
    }
    if (disabled()) {
      indicate("off");
      return;
    }
    let live = true;
    const controller = new AbortController();
    const source = {
      products: catalog.products,
      offers: catalog.offers,
      productSheets,
      checkoutPolicy,
    };
    const install = () =>
      registerShopTools(
        api,
        controller,
        shoppingReference,
        { country, language },
        async (signal) => {
          const catalogue = CONNECTED_TEST_COMMERCE ? await anonymousCatalog(signal, "") : source;
          const resolution = await fetchInventorySnapshots(
            catalogue.offers.map((offer) => offer.id),
          );
          signal.throwIfAborted();
          return groundShoppingCatalogue(catalogue, resolution);
        },
      );
    const retire = () => controller.abort();
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted && live) change((n) => n + 1);
    };
    window.addEventListener("pagehide", retire);
    window.addEventListener("pageshow", restore);
    install()
      .then(() => {
        if (live) indicate("active");
      })
      .catch(() => {
        if (live) indicate("blocked");
      });
    return () => {
      live = false;
      retire();
      window.removeEventListener("pagehide", retire);
      window.removeEventListener("pageshow", restore);
    };
  }, [attempt, ready, country, language, path, catalog, productSheets, checkoutPolicy]);
  return {
    status,
    toggle() {
      tabOff = status === "active";
      try {
        if (tabOff) sessionStorage.setItem(key, "1");
        else sessionStorage.removeItem(key);
      } catch {
        /* This document still honours the choice when storage is disabled. */
      }
      change((n) => n + 1);
    },
  };
}
