import { useState, useRef } from "react";
import { useMerchant } from "./merchant/format";
import { Barcode, CircleCheck, CircleAlert, ArrowRight } from "lucide-react";
import { gtinKey } from "../../../../../../packages/markets/gtin.mjs";
import { parseDemoPrice } from "../../../lib/commercial/demo-adapter";
import { useShopCopy, useShopDate, useShopMoney, useShopText } from "../shop/i18n";
import type { OperatorOffer } from "./server-offers";

type Variant = { sku: string; variant: string; pack: number };
type Label = { gtin: string; sku: string; pack: number; model: string; price: number };
const issues = {
  unknown: "De code staat niet in de testcatalogus.",
  barcode: "De code hoort bij een ander artikel.",
  model: "Het model wijkt af.",
  variant: "De uitvoering wijkt af.",
  pack: "Het aantal per verpakking wijkt af.",
  warehouse: "De voorraadkoppeling ontbreekt.",
  suspension: "Dit verkopersaccount is opgeschort.",
  safety: "Dit artikel is geblokkeerd.",
  listed: "Je hebt al een aanbod voor dit artikel.",
  changed: "De product- of winkelgegevens zijn gewijzigd.",
  verify: "Controleer het etiket opnieuw.",
};
type Issue = keyof typeof issues;
export type MatchCard = {
  id: string;
  seller: string;
  shop: string;
  title: string;
  reference: string;
  master: Variant & {
    product: string;
    gtin: string;
    model: string;
    source: string;
    countries: string[];
  };
  related: Variant[];
  version: number;
  action: "open" | "submit" | "match" | "return" | "withdraw";
  differences: Issue[];
  claim?: Label;
  canReview?: boolean;
  blocked?: Issue;
  reason?: Issue;
  at?: number;
  offerId?: string;
};
type Command = { id: string; version: number } & (
  | { action: "submit"; claim: Label }
  | { action: "match" | "return" | "withdraw" }
);
type Props = {
  admin: boolean;
  cards: MatchCard[];
  offers: OperatorOffer[];
  send: (input: Command) => void;
  show: (id: string) => void;
};
type ItemProps = Omit<Props, "cards"> & { card: MatchCard };
const codeError = "Controleer de lengte en het controlecijfer van de GTIN.";
const entryError = "Controleer het model, de uitvoering, het aantal en de prijs.";
const control =
  "mt-1 block w-full min-w-0 rounded-lg border border-input bg-white px-3 h-11 font-normal";
const names = { draft: "Concept", review: "Ter beoordeling", published: "Zichtbaar" };

function ReceiptForm({ card, send }: Pick<ItemProps, "card" | "send">) {
  const copy = useShopCopy(),
    t = useShopText();
  const last = card.claim;
  const { t: word } = useMerchant();
  const priceField = useRef<HTMLInputElement>(null);
  const [gtin, code] = useState(last?.gtin ?? ""),
    [model, modelOf] = useState(last?.model ?? card.master.model);
  const [sku, select] = useState(last?.sku ?? card.master.sku);
  const [units, size] = useState(String(last?.pack ?? card.master.pack));
  const [amount, setPrice] = useState(last ? (last.price / 100).toFixed(2).replace(".", ",") : "");
  const [error, warn] = useState("");
  const submit = () => {
    if (!gtinKey(gtin.trim())) return warn(codeError);
    if (
      !/^[a-z0-9][a-z0-9.:_-]{0,127}$/i.test(model.trim()) ||
      !/^([1-9]\d?|100)$/.test(units) ||
      !card.related.some((r) => r.sku === sku)
    )
      return warn(entryError);
    let price;
    try {
      price = parseDemoPrice(amount.trim());
    } catch {
      return warn(entryError);
    }
    warn("");
    send({
      id: card.id,
      version: card.version,
      action: "submit",
      claim: { gtin: gtin.trim(), sku, model: model.trim(), pack: Number(units), price },
    });
  };
  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <p className="text-sm">
        {copy("Vul de gegevens van het testetiket in. Afwijkingen gaan naar een beoordelaar.")}
      </p>
      <button
        type="button"
        className="brv-cta-quiet"
        data-testid="match-copy"
        onClick={() => {
          code(card.master.gtin);
          modelOf(card.master.model);
          size(String(card.master.pack));
          select(card.master.sku);
          warn("");
          priceField.current?.focus();
        }}
      >
        <Barcode size={17} aria-hidden />
        {word("useLabel")}
      </button>
      <div className="grid grid-cols-1 gap-3 font-semibold sm:grid-cols-2 lg:grid-cols-3">
        <label className="min-w-0">
          GTIN
          <input
            dir="ltr"
            autoComplete="off"
            data-testid="match-code"
            className={control}
            inputMode="numeric"
            value={gtin}
            onChange={(e) => code(e.target.value)}
            aria-invalid={error === codeError}
          />
        </label>
        <label className="min-w-0">
          {copy("Modelcode")}
          <input
            dir="ltr"
            className={control}
            data-testid="match-model"
            autoComplete="off"
            value={model}
            onChange={(e) => modelOf(e.target.value)}
          />
        </label>
        <label className="min-w-0">
          {copy("Uitvoering")}
          <select
            className={control}
            data-testid="match-sku"
            value={sku}
            onChange={(e) => select(e.target.value)}
          >
            {card.related.map((v) => (
              <option key={v.sku} value={v.sku}>
                {copy(v.variant)} · {t.perPack(v.pack)}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0">
          {copy("Stuks per verpakking")}
          <input
            dir="ltr"
            inputMode="numeric"
            className={control}
            value={units}
            data-testid="match-pack"
            onChange={(e) => size(e.target.value)}
          />
        </label>
        <label className="min-w-0">
          {copy("Prijs per verpakking")} (€)
          <input
            dir="ltr"
            inputMode="decimal"
            className={control}
            value={amount}
            data-testid="match-price"
            ref={priceField}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
      </div>
      {error && (
        <p role="alert" data-testid="match-error" className="font-semibold text-red-800">
          {copy(error)}
        </p>
      )}
      <button type="submit" className="brv-cta" data-testid="match-submit">
        {copy("Artikel laten controleren")}
      </button>
    </form>
  );
}
function ReviewClaim({ card, send, admin }: ItemProps) {
  const t = useShopText(),
    money = useShopMoney(),
    copy = useShopCopy();
  const [check, approve] = useState(false);
  const { claim, master, differences, blocked, id, version } = card;
  if (!claim) return null;
  const ready = !blocked && !differences.length;
  const variant = card.related.find((v) => v.sku === claim.sku);
  const compare = [
    ["GTIN", gtinKey(claim.gtin) ?? claim.gtin, master.gtin, ["unknown", "barcode"]],
    ["Modelcode", claim.model, master.model, ["model"]],
    ["Uitvoering", variant ? copy(variant.variant) : claim.sku, copy(master.variant), ["variant"]],
    ["SKU", claim.sku, master.sku, ["variant"]],
    ["Stuks per verpakking", t.perPack(claim.pack), t.perPack(master.pack), ["pack"]],
  ] as const;
  const heading = (
    <>
      {copy("Vergelijk de gegevens")} · {money(claim.price)}
    </>
  );
  const warn = "bg-amber-100 font-bold text-amber-950";
  return (
    <div className="@container space-y-3" data-testid="match-comparison">
      <div className="mt-3 text-xs @md:hidden">
        <h4 className="pb-1 font-bold">{heading}</h4>
        {compare.map(([k, value, reference, alerts]) => {
          const conflict = alerts.some((a) => differences.includes(a));
          return (
            <div className="border-t py-1.5" key={k}>
              <h5 className="mb-0.5 font-bold">{copy(k)}</h5>
              <dl>
                {[
                  [copy("Ingediend"), value],
                  [copy("Catalogus"), reference],
                ].map(([label, shown], i) => (
                  <div
                    key={label}
                    className={
                      "flex flex-wrap items-baseline justify-between gap-x-2 rounded px-1 py-0.5 " +
                      (i === 0 && conflict ? warn : "")
                    }
                  >
                    <dt>{label}</dt>
                    <dd className="ms-auto text-end tabular-nums">
                      <bdi>{shown}</bdi>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          );
        })}
      </div>
      <table className="hidden w-full table-fixed text-start text-xs @md:table @lg:text-sm">
        <caption className="py-2 text-start font-bold">{heading}</caption>
        <thead>
          <tr>
            <td className="w-[26%]" />
            <th scope="col" className="p-2 text-start">
              {copy("Ingediend")}
            </th>
            <th scope="col" className="p-2 text-start">
              {copy("Catalogus")}
            </th>
          </tr>
        </thead>
        <tbody>
          {compare.map(([k, value, reference, alerts]) => {
            const conflict = alerts.some((a) => differences.includes(a));
            return (
              <tr key={k} className="border-t border-border">
                <th scope="row" className="py-2 pe-1 text-start font-medium">
                  {copy(k)}
                </th>
                <td className={"p-2 " + (conflict ? warn : "")}>
                  <bdi>{value}</bdi>
                </td>
                <td className="p-2">
                  <bdi>{reference}</bdi>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div
        role="status"
        className={
          "flex items-start gap-2 rounded-xl p-3 font-semibold " +
          (ready ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-950")
        }
      >
        {ready ? (
          <CircleCheck aria-hidden size={18} className="shrink-0" />
        ) : (
          <CircleAlert aria-hidden size={18} className="shrink-0" />
        )}
        <div>
          <p>
            {copy(
              ready
                ? "De gegevens komen overeen. Beoordeling is nog nodig."
                : "Koppelen is geblokkeerd.",
            )}
          </p>
          {differences.map((x) => (
            <p key={x}>{copy(issues[x])}</p>
          ))}
          {blocked && <p>{copy(issues[blocked])}</p>}
        </div>
      </div>
      {!admin ? (
        <button
          type="button"
          data-testid="match-withdraw"
          className="brv-cta-quiet"
          onClick={() => send({ id, version, action: "withdraw" })}
        >
          {copy("Aanvraag intrekken")}
        </button>
      ) : !card.canReview ? (
        <p>{copy("Een andere beheerder moet dit beoordelen.")}</p>
      ) : (
        <>
          {ready && (
            <label className="flex items-start gap-2">
              <input
                className="mt-0.5 h-5 w-5 shrink-0"
                type="checkbox"
                data-testid="match-verify"
                checked={check}
                onChange={(e) => approve(e.target.checked)}
              />
              {copy("Ik heb het testetiket en de voorraad van deze winkel vergeleken.")}
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            {ready && (
              <button
                type="button"
                className="brv-cta"
                data-testid="match-approve"
                disabled={!check}
                onClick={() => send({ id, version, action: "match" })}
              >
                {copy("Koppelen en concept maken")}
              </button>
            )}
            <button
              type="button"
              className="brv-cta-quiet"
              data-testid="match-return"
              onClick={() => send({ id, version, action: "return" })}
            >
              {copy("Terug naar verkoper")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function LabelCard(props: ItemProps) {
  const { card, offers, send, show } = props;
  const copy = useShopCopy(),
    date = useShopDate(),
    t = useShopText();
  const { master, action } = card;
  const offer = offers.find((o) => o.id === card.offerId);
  const stamp = card.at ? new Date(card.at) : null;
  return (
    <section
      className="min-w-0 rounded-xl border p-3 sm:p-4"
      data-testid={"receipt-" + card.id}
      data-state={action}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-primary">{copy(card.title)}</h3>
          <p className="text-xs text-muted-foreground">
            {copy(card.shop)} · <bdi>{card.reference}</bdi>
          </p>
        </div>
        {stamp && (
          <time className="text-xs text-muted-foreground" dateTime={stamp.toISOString()}>
            {date.format(stamp)}
          </time>
        )}
      </div>
      <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-slate-50 p-3">
        <div>
          <b className="inline-flex items-center gap-2 text-xs">
            <Barcode size={16} aria-hidden />
            {copy("Testetiket")} · <bdi>{master.source}</bdi>
          </b>
          <p className="text-base font-extrabold tracking-wide">
            GTIN{" "}
            <bdi data-testid="label-gtin" className="tabular-nums">
              {master.gtin}
            </bdi>
          </p>
        </div>
        <div className="text-xs">
          <p className="font-bold">
            {copy(master.variant)} · {t.perPack(master.pack)}
          </p>
          <bdi>{master.sku}</bdi> · <bdi>{master.model}</bdi>
          <p dir="ltr">{master.countries.join(" · ")}</p>
        </div>
      </div>
      {action === "submit" ? (
        <ReviewClaim {...props} />
      ) : action === "match" ? (
        <div className="mt-3 space-y-2">
          <p className="font-bold text-emerald-900">
            {copy("Artikel gekoppeld")} {offer && " · " + copy(names[offer.state])}
          </p>
          {offer?.state === "draft" && <p>{copy("Dien het aanbod apart in voor publicatie.")}</p>}
          {offer && (
            <button
              type="button"
              data-testid="match-show-offer"
              onClick={() => show(offer.id)}
              className="brv-cta-quiet"
            >
              {copy("Aanbod openen")}
              <ArrowRight size={16} aria-hidden className="rtl:rotate-180" />
            </button>
          )}
        </div>
      ) : (
        <>
          {action === "return" && card.reason && (
            <p className="mt-3 font-semibold text-amber-900" role="status">
              {copy("Terug naar verkoper")} · {copy(issues[card.reason])}
            </p>
          )}
          {action === "withdraw" && (
            <p className="mt-3 font-semibold" role="status">
              {copy("Aanvraag ingetrokken")}
            </p>
          )}
          {card.blocked ? (
            <p role="alert" className="mt-3 font-semibold text-red-800">
              {copy(issues[card.blocked])}
            </p>
          ) : (
            <ReceiptForm card={card} send={send} />
          )}
        </>
      )}
    </section>
  );
}
export function CatalogMatching({ cards, ...rest }: Props) {
  const copy = useShopCopy();
  if (!cards.length) return null;
  return (
    <section
      className="min-w-0 space-y-3 rounded-xl border bg-white p-4 text-sm [overflow-wrap:anywhere] sm:p-5"
      data-testid="catalog-matching"
    >
      <h2 className="text-lg font-bold text-primary">
        {copy(
          rest.admin ? "Artikelkoppelingen beoordelen" : "Verkopen op een bestaande productpagina",
        )}
      </h2>
      <p>
        {copy(
          "Deze testcodes gelden alleen in het lab. Een koppeling maakt een concept. Publicatie volgt na een aparte beoordeling.",
        )}
      </p>
      {cards.map((c) => (
        <LabelCard key={c.id + "/" + c.version} card={c} {...rest} />
      ))}
    </section>
  );
}
