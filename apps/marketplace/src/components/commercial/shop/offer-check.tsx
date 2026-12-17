import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, RefreshCw, TriangleAlert } from "lucide-react";
import { readReference } from "../../../lib/commercial/offer-reference";
import { anonymousCatalog } from "../../../lib/commercial/public-assistant-catalog";
import { CONNECTED_TEST_COMMERCE } from "../../../lib/commercial/runtime-mode";
import {
  groundShoppingCatalogue,
  shoppingDesk,
  type ShoppingItem,
} from "../../../lib/commercial/shopping-assistant";
import { fetchInventorySnapshots } from "../../../lib/inventory/repository";
import { useShop } from "./shop-context";
import { countryNames, languageNames, useShopMoney, useShopCopy, useShopText } from "./i18n";
import { shoppingReference } from "./use-site-tools";
import { formattedRange } from "./delivery-date";
import { ProductImage } from "./shop-parts";

type Review =
  | { status: "loading" | "invalid" | "missing" | "offline" }
  | { status: "ready"; offer: ShoppingItem; changed: boolean };

// Input is short-lived and stays here. Both connected reads request the
// unfiltered public catalogue. Neither includes the code or buyer credentials.
export function OfferCheck({ input, close }: { input: string; close: () => void }) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText();
  const { adapter, navigate, route } = useShop();
  const [result, setResult] = useState<Review>({ status: "loading" });
  const [request, repeat] = useState(0);
  const target = readReference(input, shoppingReference.offers);
  const previous = useRef<string | null>(null);
  const entered = useRef(false);
  const notice = useRef<HTMLParagraphElement>(null);
  const last = useRef({ close, navigate });
  useEffect(() => {
    last.current = { close, navigate };
  });
  useEffect(() => {
    const code = readReference(input, shoppingReference.offers);
    if (!code) {
      setResult({ status: "invalid" });
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    async function read() {
      if (!code) return;
      const snapshot = adapter.getSnapshot();
      if (!snapshot.restored || snapshot.operator) throw Error("UNAVAILABLE");
      const catalogue = CONNECTED_TEST_COMMERCE ? await anonymousCatalog(signal, "") : snapshot;
      const resolution = await fetchInventorySnapshots(catalogue.offers.map((offer) => offer.id));
      if (signal.aborted) return;
      const source = groundShoppingCatalogue(catalogue, resolution);
      const { country, language, offerId } = code;
      const desk = shoppingDesk(shoppingReference, source, Date.now());
      const { selected } = desk.product({ country, language, offerId });
      if (!selected?.shopCode) {
        setResult({ status: "missing" });
        return;
      }
      if (previous.current === selected.shopCode) {
        previous.current = null;
        if (CONNECTED_TEST_COMMERCE) {
          // A fresh product document also refreshes the normal storefront's
          // public catalogue. Never display a cached pre-review price.
          window.location.assign(selected.productPath);
        } else {
          last.current.close();
          last.current.navigate(selected.productPath);
        }
        return;
      }
      const changed = previous.current !== null || code.code !== selected.shopCode;
      previous.current = null;
      setResult({ status: "ready", offer: selected, changed });
    }
    void read().catch(() => {
      if (!signal.aborted) setResult({ status: "offline" });
    });
    return () => controller.abort();
  }, [input, adapter, request]);

  useEffect(() => {
    if (entered.current && result.status !== "loading") notice.current?.focus();
  }, [result]);
  function review(shopCode: string | null) {
    previous.current = shopCode;
    entered.current = true;
    setResult({ status: "loading" });
    repeat((v) => v + 1);
  }
  if (!target || result.status !== "ready") {
    const message =
      !target || result.status === "invalid"
        ? "Controleer de aanbodcode en kopieer hem volledig uit je gesprek."
        : result.status === "missing"
          ? "Deze aanbieding is niet meer beschikbaar. Zoek opnieuw om zelf een andere te kiezen."
          : result.status === "offline"
            ? "Het aanbod kon niet worden gecontroleerd. Probeer het opnieuw."
            : "Aanbod controleren…";
    return (
      <div
        className="bv-offer-check"
        data-testid="code-review"
        data-state={!target ? "invalid" : result.status}
      >
        <p tabIndex={-1} ref={notice} role="status">
          {copy(message)}
        </p>
        {result.status === "offline" && (
          <button
            className="brv-cta-quiet"
            data-testid="code-retry"
            type="button"
            onClick={() => review(null)}
          >
            <RefreshCw size={17} aria-hidden />
            {t.retry}
          </button>
        )}
      </div>
    );
  }
  const { offer, changed } = result;
  return (
    <div
      className="bv-offer-check"
      data-testid="code-review"
      data-state={changed ? "changed" : "ready"}
      data-offer={offer.offerId}
    >
      <p tabIndex={-1} ref={notice} role="status" className="bv-offer-notice">
        {changed ? <TriangleAlert size={20} aria-hidden /> : <CheckCircle2 size={20} aria-hidden />}
        {copy(
          changed
            ? "De prijs of bezorging is veranderd. Controleer de nieuwe gegevens."
            : "Dit aanbod komt overeen met je code.",
        )}
      </p>
      <div className="bv-offer-story">
        <ProductImage seed={offer.productId} title="" sku={offer.skuId} />
        <div>
          <h3 lang={target.language} dir="auto">
            {offer.title}
          </h3>
          <p>
            {offer.variant && (
              <>
                <bdi lang={target.language}>{offer.variant}</bdi> ·{" "}
              </>
            )}
            {t.perPack(offer.packQuantity)}
          </p>
          <strong>
            <bdi lang={target.language}>{offer.seller}</bdi>
          </strong>
        </div>
      </div>
      <dl>
        <div>
          <dt>{copy("Bezorgland en taal")}</dt>
          <dd>
            <bdi>
              {copy(countryNames[target.country])} · {languageNames[target.language]}
            </bdi>
          </dd>
        </div>
        <div>
          <dt>{copy("Per verpakking")}</dt>
          <dd>
            <bdi>{money(offer.packCents)}</bdi>
          </dd>
        </div>
        <div>
          <dt>{copy("Bezorging")}</dt>
          <dd>
            <bdi>{money(offer.deliveryCents)}</bdi>
          </dd>
        </div>
        <div>
          <dt>{copy("Totaal bezorgd")}</dt>
          <dd>
            <bdi data-testid="code-total">{money(offer.deliveredCents)}</bdi>
          </dd>
        </div>
      </dl>
      {offer.estimatedArrival && (
        <p>
          {copy("Verwacht")}{" "}
          <bdi>{formattedRange(offer.estimatedArrival, route.language, target.country, true)}</bdi>
        </p>
      )}
      <small>{copy("De code reserveert geen prijs of voorraad. Je bestelt nog niets.")}</small>
      <button
        className="brv-cta"
        type="button"
        data-testid="code-product"
        onClick={() => review(offer.shopCode)}
      >
        {copy("Bekijk product")}
        <ArrowRight size={18} aria-hidden className="bv-forward" />
      </button>
    </div>
  );
}
