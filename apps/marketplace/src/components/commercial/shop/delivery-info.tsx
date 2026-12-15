import { Truck } from "lucide-react";
import { useShopLanguage, useShopMoney, useShopCopy, useShopText } from "./i18n";
import type { DemoOffer } from "../../../lib/commercial/demo-adapter";
import { useShop } from "./shop-context";
import {
  deliveryPrice,
  deliveryProfile,
  type DeliveryRate,
  type DeliveryService,
} from "../../../../../../packages/markets/delivery-rates.mjs";
import { deliveryWindow } from "../../../../../../packages/markets/delivery-calendar.mjs";
import { formattedRange, useDeliveryClock, workingDays } from "./delivery-date";

export function Arrival({
  rate,
  service = "standaard",
  at,
}: {
  rate?: DeliveryRate;
  service?: DeliveryService;
  at: number | null;
}) {
  const copy = useShopCopy(),
    lang = useShopLanguage();
  const {
    route: { country },
  } = useShop();
  const rule = deliveryProfile(rate)[service];
  if (!rule) return null;
  const range = at === null ? null : deliveryWindow(at, country, service, rate);
  return (
    <bdi data-testid={"arrival-" + service} data-from={range?.from} data-to={range?.to}>
      {range ? formattedRange(range, lang, country) : workingDays(rule, copy)}
    </bdi>
  );
}

export function DeliveryInfo({ offer, quantity }: { offer: DemoOffer; quantity: number }) {
  const {
    route: { country },
  } = useShop();
  const copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText(),
    now = useDeliveryClock();
  const rate = offer.rates?.[country],
    card = deliveryProfile(rate);
  if (offer.availabilityExample < 1) return null;
  return (
    <div className="bv-shipping-info" data-testid="product-shipping-info">
      <Truck size={20} aria-hidden="true" />
      <div className="bv-delivery-terms">
        <b>{copy("Verwachte bezorging")}</b>
        {(["standaard", "express"] as const).map((method) => {
          if (!card[method]) return null;
          const cost = deliveryPrice(method, offer.priceCents * quantity, rate);
          return (
            <div className="bv-delivery-option" key={method}>
              <span>{method === "express" ? t.express : t.standard}</span>
              <strong data-testid={"product-delivery-" + method} data-cents={cost}>
                {cost ? money(cost) : t.free}
              </strong>
              <span>
                <Arrival rate={rate} service={method} at={now} />
              </span>
            </div>
          );
        })}
        {card.standaard.freeFromCents !== null && (
          <p>
            {t.freeFrom} <bdi>{money(card.standaard.freeFromCents)}</bdi> ·{" "}
            {copy("Per bestelling bij deze winkel")}
          </p>
        )}
        {!card.express && <p>{copy("Alleen standaardbezorging")}</p>}
        <small>
          {copy(
            "Testindicatie voor de bezorgdatum. Weekenden en enkele feestdagen tellen niet mee.",
          )}
        </small>
      </div>
    </div>
  );
}
