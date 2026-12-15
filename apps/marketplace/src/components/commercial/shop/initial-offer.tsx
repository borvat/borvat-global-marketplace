import type { InitialOffer } from "../../../lib/commercial/product-document";
import { useShopCopy, useShopMoney, useShopText } from "./i18n";

// Read-only document content. Replace with the session-aware view on hydration.
// Do not expose buttons, ratings, counts or any information from a buyer account here.
export function InitialOfferSummary({ offer }: { offer: InitialOffer }) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText();
  return (
    <article data-testid="initial-offer" data-offer={offer.offerId} data-sku={offer.skuId}>
      <p className="bv-subtle">{t.testBanner}</p>
      <h1 className="text-2xl font-bold" data-testid="initial-title">
        {offer.title}
      </h1>
      <p>{offer.description}</p>
      <p data-testid="initial-seller">
        {t.soldBy} <bdi>{offer.seller}</bdi>
      </p>
      <p data-cents={offer.packCents} data-testid="initial-price">
        <strong>
          <bdi>{money(offer.packCents)}</bdi>
        </strong>{" "}
        · {t.perPack(offer.packQuantity)}
        {offer.variant && (
          <>
            {" "}
            · <bdi>{offer.variant}</bdi>
          </>
        )}
      </p>
      <p data-cents={offer.deliveryCents} data-testid="initial-delivery">
        {copy("Bezorging")} <bdi>{money(offer.deliveryCents)}</bdi>
      </p>
      <p className="bv-cost-assurance" data-cents={offer.deliveredCents} data-testid="single-total">
        <span>{copy("Prijs inclusief standaardbezorging")}</span>{" "}
        <bdi>{money(offer.deliveredCents)}</bdi>
      </p>
    </article>
  );
}
