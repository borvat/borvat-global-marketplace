import { useState, useRef, useEffect } from "react";
import { ArrowRight, Check, Sparkle } from "lucide-react";
import { basketOption, type BasketOption } from "../../../lib/commercial/basket-check";
import { useShop } from "./shop-context";
import { ShopDialog } from "./shop-header";
import { ProductMedia } from "./shop-parts";
import { useShopCopy, useShopMoney, useShopText } from "./i18n";

const changed = "Je mandje of de aanbieding is gewijzigd. Vergelijk opnieuw.";
export function BasketCheck() {
  const { snapshot, adapter, route } = useShop(),
    copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText();
  const [chosen, setChosen] = useState<BasketOption | null>(null);
  const [error, setError] = useState("");
  const [accepted, setAccepted] = useState<typeof snapshot.cart | null>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const option = basketOption(snapshot, route.country);
  const current = accepted === snapshot.cart;
  useEffect(() => {
    if (current) notice.current?.focus();
  }, [accepted, current]);
  if (!option && !chosen && !current) return null;
  const close = () => {
    setChosen(null);
    setError("");
  };
  const apply = () => {
    if (!chosen || option?.key !== chosen.key) return;
    try {
      adapter.acceptBasketOption(route.country, chosen.key);
      setAccepted(adapter.getSnapshot().cart);
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : changed);
    }
  };
  const valid = chosen?.key === option?.key;
  return (
    <div className="bv-basket-check">
      {current && (
        <p
          className="bv-checked"
          ref={notice}
          tabIndex={-1}
          role="status"
          data-testid="switch-success"
        >
          <Check aria-hidden size={19} />
          {copy("Verkoper gewijzigd. Controleer je mandje.")}
        </p>
      )}
      {option && (
        <section data-testid="basket-option" className="bv-save-choice">
          <div>
            <h2>
              <Sparkle fill="#ffdd4c" stroke="currentColor" aria-hidden size={20} />
              {copy("Goedkoper met dezelfde artikelen")}
            </h2>
            <p>
              {copy("Je bespaart")}{" "}
              <bdi data-testid="switch-saving">
                {money(option.before.total - option.after.total)}
              </bdi>{" "}
              · {t.standard}
            </p>
          </div>
          <button
            type="button"
            className="bv-link"
            data-testid="switch-review"
            onClick={() => setChosen(option)}
          >
            {copy("Vergelijk met verzending")}{" "}
            <ArrowRight size={17} className="bv-forward" aria-hidden />
          </button>
        </section>
      )}
      {chosen && (
        <ShopDialog title={copy("Vergelijk met verzending")} close={close}>
          <div data-testid="switch-comparison" className="bv-switch-review">
            <div className="bv-switch-product">
              <ProductMedia
                size="sm"
                title={copy(chosen.title)}
                seed={chosen.source.productId}
                sku={chosen.source.skuId}
              />
              <div>
                <b>
                  {chosen.quantity} × {copy(chosen.title)}
                </b>
                {chosen.source.variant !== "Voorbeeldvariant" && (
                  <p>{copy(chosen.source.variant)}</p>
                )}
                <small>
                  <bdi>{chosen.source.skuId}</bdi>
                  {chosen.source.packQuantity > 1 && (
                    <>
                      {" "}
                      · {copy("Inhoud")} {chosen.source.packQuantity}
                    </>
                  )}
                </small>
              </div>
            </div>
            <p>
              {copy(
                "We vergelijken één artikel bij een andere verkoper. Uitvoering, verpakking en aantal blijven gelijk.",
              )}
            </p>
            <table>
              <caption>
                {copy(
                  snapshot.checkoutPolicy === "separate"
                    ? "Hele mandje met standaardverzending per verkoper"
                    : "Hele mandje met één standaardverzending",
                )}
              </caption>
              <thead>
                <tr>
                  <td />
                  <th scope="col">{copy("Huidige keuze")}</th>
                  <th scope="col">{copy("Andere keuze")}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">{t.soldBy}</th>
                  <td>{copy(chosen.source.sellerName)}</td>
                  <td>{copy(chosen.target.sellerName)}</td>
                </tr>
                <tr>
                  <th scope="row">
                    {copy(
                      chosen.source.packQuantity === 1 ? "Prijs per stuk" : "Prijs per verpakking",
                    )}
                  </th>
                  <td>
                    <bdi>{money(chosen.source.priceCents)}</bdi>
                  </td>
                  <td>
                    <bdi>{money(chosen.target.priceCents)}</bdi>
                  </td>
                </tr>
                <tr>
                  <th scope="row">{t.subtotal}</th>
                  <td>
                    <bdi>{money(chosen.before.items)}</bdi>
                  </td>
                  <td>
                    <bdi>{money(chosen.after.items)}</bdi>
                  </td>
                </tr>
                <tr>
                  <th scope="row">{t.shipping}</th>
                  <td>
                    <bdi>{money(chosen.before.shipping)}</bdi>
                  </td>
                  <td>
                    <bdi>{money(chosen.after.shipping)}</bdi>
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{t.total}</th>
                  <td>
                    <bdi data-testid="switch-before">{money(chosen.before.total)}</bdi>
                  </td>
                  <td>
                    <bdi data-testid="switch-after">{money(chosen.after.total)}</bdi>
                  </td>
                </tr>
              </tfoot>
            </table>
            <div className="bv-switch-note">
              <strong>
                {copy("Je bespaart")} <bdi>{money(chosen.before.total - chosen.after.total)}</bdi>
              </strong>
              {chosen.target.priceCents > chosen.source.priceCents && (
                <p>{copy("Het artikel is hier duurder. Je bespaart op de verzending.")}</p>
              )}
              <p>{copy("De prijs wordt bij het afrekenen gecontroleerd.")}</p>
            </div>
            {(!valid || error) && (
              <p role="alert" className="text-destructive">
                {copy(error || changed)}
              </p>
            )}
            <button
              type="button"
              data-testid="switch-confirm"
              onClick={apply}
              disabled={!valid || !!error}
              className="brv-cta"
            >
              {copy("Deze verkoper kiezen")}
            </button>
            <button type="button" data-testid="switch-cancel" onClick={close} className="bv-link">
              {copy("Mijn keuze houden")}
            </button>
          </div>
        </ShopDialog>
      )}
    </div>
  );
}
