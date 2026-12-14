import { useState, useRef, useEffect, useMemo } from "react";
import { ArrowRight, Check, Sparkle, Undo2, Clock3, Store } from "lucide-react";
import {
  basketRecommendations,
  type BasketIdea,
  type BasketPlan,
} from "../../../lib/commercial/basket-plan";
import type { DemoSnapshot } from "../../../lib/commercial/demo-adapter";
import { deliveryWindow } from "../../../../../../packages/markets/delivery-calendar.mjs";
import { useShop } from "./shop-context";
import { ShopDialog } from "./shop-header";
import { ProductMedia } from "./shop-parts";
import { useShopCopy, useShopLanguage, useShopMoney, useShopText } from "./i18n";
import { Arrival } from "./delivery-info";
import { formattedRange, useDeliveryClock } from "./delivery-date";

const changed = "Je mandje of de aanbieding is gewijzigd. Vergelijk opnieuw.";
type Change = BasketPlan["changes"][number];
type Feedback = {
  cart: DemoSnapshot["cart"];
  offers: DemoSnapshot["offers"];
  country: string;
  key?: string;
  multiple: boolean;
};

function Item({ line, compare }: { line: Change; compare: boolean }) {
  const copy = useShopCopy(),
    money = useShopMoney();
  const { title, source, target, quantity } = line;
  return (
    <div data-testid={"switch-line-" + source.id} className="bv-switch-product">
      <ProductMedia size="sm" title={copy(title)} seed={source.productId} sku={source.skuId} />
      <div>
        <b>
          {quantity} × {copy(title)}
        </b>
        {source.variant !== "Voorbeeldvariant" && <p>{copy(source.variant)}</p>}
        <small>
          <bdi>{source.skuId}</bdi>
          {source.packQuantity > 1 && (
            <>
              {" "}
              · {copy("Inhoud")} {source.packQuantity}
            </>
          )}
        </small>
        {compare && (
          <div className="bv-seller-change">
            <span>
              <span className="sr-only">{copy("Huidige verkoper")} </span>
              {copy(source.sellerName)} · <bdi>{money(source.priceCents)}</bdi>
            </span>
            <ArrowRight className="bv-forward" size={16} aria-hidden />
            <strong>
              <span className="sr-only">{copy("Voorgestelde verkoper")} </span>
              {copy(target.sellerName)} · <bdi>{money(target.priceCents)}</bdi>
            </strong>
          </div>
        )}
      </div>
    </div>
  );
}

function Difference({ plan, main = false }: { plan: BasketPlan; main?: boolean }) {
  const copy = useShopCopy(),
    money = useShopMoney();
  const amount = plan.after.total - plan.before.total;
  return amount === 0 ? (
    <>{copy("Zelfde totaalprijs")}</>
  ) : (
    <>
      {copy(amount < 0 ? "Je bespaart" : "Je betaalt extra")}{" "}
      <bdi data-testid={main && amount < 0 ? "switch-saving" : undefined}>
        {money(Math.abs(amount))}
      </bdi>
    </>
  );
}

function LastArrival({
  plan,
  now,
  row = false,
}: {
  plan: BasketPlan;
  now: number | null;
  row?: boolean;
}) {
  const copy = useShopCopy(),
    language = useShopLanguage(),
    {
      route: { country },
    } = useShop();
  if (!plan.separate || now === null) return null;
  const latest = (groups: BasketPlan["original"]) =>
    groups
      .map((g) => deliveryWindow(now, country, "standaard", g.rate).to)
      .sort()
      .at(-1)!;
  const before = latest(plan.original),
    after = latest(plan.proposed);
  if (before === after) return null;
  const date = (d: string) => (
    <bdi>
      <time dateTime={d}>
        {formattedRange(
          { from: d, to: d },
          language,
          country,
          before.slice(0, 4) !== after.slice(0, 4),
        )}
      </time>
    </bdi>
  );
  const label = copy("Laatste verwachte bezorgdag");
  return row ? (
    <tr data-testid="switch-arrival">
      <th scope="row">{label}</th>
      <td>{date(before)}</td>
      <td>{date(after)}</td>
    </tr>
  ) : (
    <p className={after > before ? "bv-choice-slower" : ""}>
      {label} {date(before)} <ArrowRight className="bv-forward" aria-hidden size={14} />{" "}
      <span className="sr-only">{copy("Andere keuze")} </span>
      {date(after)}
    </p>
  );
}

function Suggestion({
  idea,
  now,
  review,
}: {
  idea: BasketIdea;
  now: number | null;
  review: () => void;
}) {
  const copy = useShopCopy(),
    t = useShopText();
  const [goal] = idea.goals;
  const price = goal === "price";
  const label = copy(
    price
      ? "Goedkoper met dezelfde artikelen"
      : goal === "earlier"
        ? "Eerder in huis verwacht"
        : "Bij minder winkels bestellen",
  );
  const Icon = price ? Sparkle : goal === "earlier" ? Clock3 : Store;
  return (
    <section
      data-testid={price ? "basket-option" : "priority-" + goal}
      aria-label={label}
      className={"bv-save-choice bv-choice-" + goal}
    >
      <div>
        <h2>
          <Icon fill={price ? "#ffdd4c" : "none"} stroke="currentColor" aria-hidden size={20} />
          {label}
        </h2>
        <p>
          <Difference plan={idea} main={price} />
          {" · "}
          {t.standard}
          {idea.changes.length > 1 && (
            <>
              {" · "}
              {copy("Gewijzigde artikelen")}{" "}
              <bdi data-testid={price ? "switch-count" : undefined}>{idea.changes.length}</bdi>
            </>
          )}
        </p>
        <LastArrival plan={idea} now={now} />
        {idea.original.length !== idea.proposed.length && (
          <p>
            {copy(idea.separate ? "Afzonderlijke bestellingen" : "Winkels in je mandje")}{" "}
            <bdi>{idea.original.length}</bdi>{" "}
            <ArrowRight className="bv-forward" aria-hidden size={14} />{" "}
            <span className="sr-only">{copy("Andere keuze")} </span>
            <bdi>{idea.proposed.length}</bdi>
          </p>
        )}
      </div>
      <button
        type="button"
        className="bv-link"
        data-testid={price ? "switch-review" : "review-" + goal}
        aria-label={copy("Vergelijk met verzending") + " · " + label}
        onClick={review}
      >
        {copy("Vergelijk met verzending")}{" "}
        <ArrowRight size={17} className="bv-forward" aria-hidden />
      </button>
    </section>
  );
}

function CompareShipping({ plan, now }: { plan: BasketPlan; now: number | null }) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText();
  const {
    route: { country },
  } = useShop();
  if (!plan.separate) return null;
  const latest = (groups: BasketPlan["original"]) =>
    now === null
      ? ""
      : (groups
          .map((g) => deliveryWindow(now, country, "standaard", g.rate).to)
          .sort()
          .at(-1) ?? "");
  return (
    <div>
      {latest(plan.proposed) > latest(plan.original) && (
        <p className="bv-arrival-caution" data-testid="switch-later">
          {copy("Let op: de laatste bezorging kan later zijn.")}
        </p>
      )}
      <details className="bv-shipping-compare" data-testid="switch-shipping">
        <summary>{copy("Verzending per winkel vergelijken")}</summary>
        {[plan.original, plan.proposed].map((groups, i) => (
          <div key={i}>
            <h3>{copy(i === 0 ? "Huidige keuze" : "Andere keuze")}</h3>
            <ul>
              {groups.map((g) => (
                <li key={g.sellerId}>
                  <div>
                    {copy(g.name)} <bdi>{g.shipping ? money(g.shipping) : t.free}</bdi>
                  </div>
                  <small>
                    {copy("Verwachte bezorging")} · <Arrival rate={g.rate} at={now} />
                  </small>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </details>
    </div>
  );
}

function Comparison({ chosen, now }: { chosen: BasketPlan; now: number | null }) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText();
  const single = chosen.changes.length === 1 ? chosen.changes[0] : null;
  const { before, after } = chosen;
  return (
    <>
      {single ? (
        <>
          <Item line={single} compare={false} />
          <p>
            {copy(
              "We vergelijken één artikel bij een andere verkoper. Uitvoering, verpakking en aantal blijven gelijk.",
            )}
          </p>
        </>
      ) : (
        <>
          <p>
            {copy(
              "Zelfde artikelen, maten en aantallen. Alleen de verkopers hieronder veranderen.",
            )}
          </p>
          <div className="bv-plan-items" data-testid="switch-changes">
            <span>{copy("Prijs per verpakking bij elke verkoper")}</span>
            {chosen.changes.map((line) => (
              <Item key={line.source.id} line={line} compare />
            ))}
          </div>
        </>
      )}
      <table>
        <caption>
          {copy(
            chosen.separate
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
          {single && (
            <>
              <tr>
                <th scope="row">{t.soldBy}</th>
                <td>{copy(single.source.sellerName)}</td>
                <td>{copy(single.target.sellerName)}</td>
              </tr>
              <tr>
                <th scope="row">
                  {copy(
                    single.source.packQuantity === 1 ? "Prijs per stuk" : "Prijs per verpakking",
                  )}
                </th>
                <td>
                  <bdi>{money(single.source.priceCents)}</bdi>
                </td>
                <td>
                  <bdi>{money(single.target.priceCents)}</bdi>
                </td>
              </tr>
            </>
          )}
          {(!single || chosen.original.length !== chosen.proposed.length) && (
            <tr data-testid="switch-shops">
              <th scope="row">
                {copy(chosen.separate ? "Afzonderlijke bestellingen" : "Winkels in je mandje")}
              </th>
              <td>{chosen.original.length}</td>
              <td>{chosen.proposed.length}</td>
            </tr>
          )}
          <LastArrival plan={chosen} now={now} row />
          <tr>
            <th scope="row">{t.subtotal}</th>
            <td>
              <bdi>{money(before.items)}</bdi>
            </td>
            <td>
              <bdi>{money(after.items)}</bdi>
            </td>
          </tr>
          <tr>
            <th scope="row">{t.shipping}</th>
            <td>
              <bdi>{money(before.shipping)}</bdi>
            </td>
            <td>
              <bdi>{money(after.shipping)}</bdi>
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t.total}</th>
            <td>
              <bdi data-testid="switch-before">{money(before.total)}</bdi>
            </td>
            <td>
              <bdi data-testid="switch-after">{money(after.total)}</bdi>
            </td>
          </tr>
        </tfoot>
      </table>
      <CompareShipping plan={chosen} now={now} />
      <div
        className={
          "bv-switch-note" +
          (after.total > before.total
            ? " bv-switch-extra"
            : after.total === before.total
              ? " bv-switch-equal"
              : "")
        }
      >
        <strong data-testid="switch-difference">
          <Difference plan={chosen} />
        </strong>
        {after.total < before.total && after.items > before.items && (
          <p>
            {copy(
              single
                ? "Het artikel is hier duurder. Je bespaart op de verzending."
                : "De artikelen samen kosten meer. Je bespaart op de verzending.",
            )}
          </p>
        )}
        {chosen.original.length > chosen.proposed.length && (
          <p>{copy("Eén winkel kan meerdere pakketten versturen.")}</p>
        )}
        <p>{copy("De prijs wordt bij het afrekenen gecontroleerd.")}</p>
      </div>
    </>
  );
}

export function BasketCheck() {
  const {
      snapshot,
      adapter,
      route: { country },
    } = useShop(),
    copy = useShopCopy(),
    now = useDeliveryClock();
  const [chosen, setChosen] = useState<BasketPlan | null>(null);
  const [error, setError] = useState("");
  const [accepted, setAccepted] = useState<Feedback | null>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const ideas = useMemo(
    () => basketRecommendations(snapshot, country, now),
    [snapshot, country, now],
  );
  const valid = ideas.some((o) => o.key === chosen?.key);
  const current =
    accepted?.cart === snapshot.cart &&
    accepted.offers === snapshot.offers &&
    accepted.country === country;
  useEffect(() => {
    if (current) notice.current?.focus();
  }, [accepted, current]);
  if (!ideas.length && !chosen && !current) return null;
  const close = () => {
    setChosen(null);
    setError("");
  };
  const apply = () => {
    if (!chosen || !valid) return;
    try {
      adapter.acceptBasketOption(country, chosen.key);
      setAccepted({
        country,
        cart: adapter.getSnapshot().cart,
        offers: snapshot.offers,
        key: chosen.key,
        multiple: chosen.changes.length > 1,
      });
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : changed);
    }
  };
  const undo = () => {
    if (!current || !accepted.key) return;
    try {
      adapter.undoBasketOption(country, accepted.key);
      setAccepted({ ...accepted, key: undefined, cart: adapter.getSnapshot().cart });
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : changed);
    }
  };
  return (
    <div className="bv-basket-check">
      {current && (
        <div className="bv-checked">
          <p
            ref={notice}
            tabIndex={-1}
            role="status"
            data-testid={accepted.key ? "switch-success" : "switch-restored"}
          >
            <Check aria-hidden size={19} />
            {copy(
              !accepted.key
                ? "Je vorige keuze is hersteld."
                : accepted.multiple
                  ? "Je keuze is aangepast. Controleer je mandje."
                  : "Verkoper gewijzigd. Controleer je mandje.",
            )}
          </p>
          {accepted.key && (
            <button type="button" className="bv-link" data-testid="switch-undo" onClick={undo}>
              <Undo2 size={16} aria-hidden className="bv-forward" />
              {copy("Wijziging ongedaan maken")}
            </button>
          )}
          {error && !chosen && <p role="alert">{copy(error)}</p>}
        </div>
      )}
      {ideas.map((idea) => (
        <Suggestion
          key={idea.goals[0]}
          idea={idea}
          now={now}
          review={() => {
            setChosen(idea);
            setError("");
          }}
        />
      ))}
      {chosen && (
        <ShopDialog title={copy("Vergelijk met verzending")} close={close}>
          <div data-testid="switch-comparison" className="bv-switch-review">
            <Comparison chosen={chosen} now={now} />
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
              {copy(
                chosen.changes.length === 1 ? "Deze verkoper kiezen" : "Deze combinatie kiezen",
              )}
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
