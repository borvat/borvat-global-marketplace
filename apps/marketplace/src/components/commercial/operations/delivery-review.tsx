import { useState } from "react";
import { ChevronDown, Truck } from "lucide-react";
import {
  PROFILE_IDS,
  DELIVERY_PROFILES,
  BASE_PROFILE,
  type DeliveryCommand,
  type ProfileId,
  type ReviewAction,
} from "../../../../../../packages/markets/delivery-rates.mjs";
import { COUNTRIES, type BuyerCountry } from "../../../../../../packages/markets/index.mjs";
import type { OperatorDelivery } from "../../../lib/commercial/local-delivery";
import { workingDays } from "../shop/delivery-date";
import { profileTitles } from "../shop/delivery-copy";
import { countryNames, useShopCopy, useShopMoney, useShopText } from "../shop/i18n";

function Terms({ id, label }: { id: ProfileId; label: string }) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText(),
    card = DELIVERY_PROFILES[id];
  return (
    <section className="op-terms" data-profile={id}>
      <small>{label}</small>
      <h3>{copy(profileTitles[id])}</h3>
      <dl>
        {(["standaard", "express"] as const).map((method) => {
          const rule = card[method];
          if (!rule)
            return (
              <div key={method}>
                <dt>{t.express}</dt>
                <dd>{copy("Alleen standaardbezorging")}</dd>
              </div>
            );
          return (
            <div key={method}>
              <dt>{method === "standaard" ? t.standard : t.express}</dt>
              <dd>
                <strong>
                  <bdi>{rule.priceCents === 0 ? t.free : money(rule.priceCents)}</bdi>
                </strong>{" "}
                · {workingDays(rule, copy)}
                {rule.freeFromCents !== null && (
                  <p>
                    {t.freeFrom} <bdi>{money(rule.freeFromCents)}</bdi>
                  </p>
                )}
              </dd>
            </div>
          );
        })}
        <div>
          <dt>{copy("Bestel vóór")}</dt>
          <dd>
            <bdi>{card.cutoffHour}:00</bdi>
            <small>{copy("Lokale tijd van de bestemming")}</small>
          </dd>
        </div>
      </dl>
    </section>
  );
}
function Request({
  row,
  admin,
  busy,
  submit,
}: {
  row: OperatorDelivery;
  admin: boolean;
  busy: boolean;
  submit: (v: DeliveryCommand) => void;
}) {
  const copy = useShopCopy();
  const current = row.active?.id ?? BASE_PROFILE;
  const [choice, choose] = useState<ProfileId>(current);
  const candidate = row.pending ?? choice;
  const send = (action: ReviewAction) =>
    submit({
      sellerId: row.sellerId,
      country: row.country,
      version: row.version,
      profileId: candidate,
      action,
    });
  return (
    <>
      {!admin && !row.pending && (
        <label className="op-rate-choice">
          {copy("Tarief voorstellen")}
          <select
            value={choice}
            data-testid="delivery-select"
            onChange={(event) => choose(event.target.value as ProfileId)}
            disabled={busy}
          >
            {PROFILE_IDS.map((id) => (
              <option key={id} value={id}>
                {copy(profileTitles[id])}
                {id === current ? " · " + copy("Actief tarief") : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="op-rate-pair">
        <Terms id={current} label={copy("Actief tarief")} />
        {candidate !== current && <Terms id={candidate} label={copy("Voorgesteld tarief")} />}
      </div>
      <div className="op-tools" role="group" aria-label={copy(countryNames[row.country])}>
        {row.pending && (
          <span className="op-rate-state" role="status">
            {copy("Wacht op beoordeling")}
          </span>
        )}
        {!row.pending && row.lastAction && (
          <span role="status">
            {copy(
              row.lastAction === "decline"
                ? "Voorstel afgewezen"
                : row.lastAction === "withdraw"
                  ? "Voorstel ingetrokken"
                  : "Tarief bijgewerkt",
            )}
          </span>
        )}
        {!admin &&
          (row.pending ? (
            <button
              className="brv-cta-quiet"
              data-testid="delivery-withdraw"
              type="button"
              disabled={busy}
              onClick={() => send("withdraw")}
            >
              {copy("Voorstel intrekken")}
            </button>
          ) : (
            <button
              className="brv-cta"
              data-testid="delivery-propose"
              type="button"
              disabled={busy || current === choice}
              onClick={() => send("propose")}
            >
              {copy("Voorstel indienen")}
            </button>
          ))}
        {admin &&
          row.pending &&
          (row.mayReview ? (
            <>
              <button
                className="brv-cta"
                data-testid="delivery-approve"
                type="button"
                disabled={busy}
                onClick={() => send("approve")}
              >
                {copy("Tarief goedkeuren")}
              </button>
              <button
                className="brv-cta-quiet"
                data-testid="delivery-decline"
                type="button"
                disabled={busy}
                onClick={() => send("decline")}
              >
                {copy("Tarief afwijzen")}
              </button>
            </>
          ) : (
            <span>{copy("Een andere beheerder moet dit beoordelen.")}</span>
          ))}
      </div>
    </>
  );
}

export function DeliveryReview({
  rows,
  admin,
  busy = false,
  local = false,
  submit,
}: {
  rows: OperatorDelivery[];
  admin: boolean;
  busy?: boolean;
  local?: boolean;
  submit: (input: DeliveryCommand) => void;
}) {
  const copy = useShopCopy();
  const [seller, setSeller] = useState("");
  const [country, select] = useState<BuyerCountry | null>(null);
  if (!rows.length) return null;
  const sellers = new Map(rows.map((r) => [r.sellerId, r.sellerName]));
  const pending = rows.filter((r) => r.pending);
  const chosen = sellers.has(seller) ? seller : (pending[0] ?? rows[0]).sellerId;
  const shop = rows.filter((r) => r.sellerId === chosen);
  const current = shop.find((r) => r.country === country) ?? shop.find((r) => r.pending) ?? shop[0];
  return (
    <details className="op-panel op-rates" data-testid="delivery-review">
      <summary data-testid="delivery-open">
        <Truck size={20} aria-hidden="true" />
        <span>{copy("Verzendtarieven per land")}</span>
        {pending.length > 0 && (
          <strong>
            {pending.length} · {copy("Wacht op beoordeling")}
          </strong>
        )}
        <ChevronDown size={18} aria-hidden="true" />
      </summary>
      <p>
        {copy(
          "Testtarieven in euro. Nieuwe tarieven gelden na goedkeuring, alleen voor nieuwe bestellingen.",
        )}{" "}
        {local && copy("Na de eerste goedkeuring reken je in deze demo per winkel af.")}
      </p>
      {admin && (
        <label>
          {copy("Verkoper")}
          <select
            value={chosen}
            data-testid="delivery-seller"
            onChange={(event) => {
              setSeller(event.target.value);
              select(null);
            }}
            disabled={busy}
          >
            {[...sellers].map(([id, name]) => {
              const n = pending.filter((p) => p.sellerId === id).length;
              return (
                <option key={id} value={id}>
                  {copy(name)}
                  {n ? " · " + n + " " + copy("Wacht op beoordeling") : ""}
                </option>
              );
            })}
          </select>
        </label>
      )}
      <div className="op-rate-countries" role="group" aria-label={copy("Bezorgland")}>
        {COUNTRIES.map((code) => {
          const term = shop.find((r) => r.country === code);
          if (!term) return null;
          return (
            <button
              type="button"
              key={code}
              disabled={busy}
              onClick={() => {
                setSeller(chosen);
                select(code);
              }}
              data-testid={"delivery-country-" + code}
              aria-pressed={current.country === code}
            >
              {copy(countryNames[code])}
              <small>
                {term.pending
                  ? "● " + copy("Wacht op beoordeling")
                  : copy(profileTitles[term.active?.id ?? BASE_PROFILE])}
              </small>
            </button>
          );
        })}
      </div>
      <Request
        key={current.sellerId + "/" + current.country + "/" + current.version}
        row={current}
        admin={admin}
        submit={(input) => {
          setSeller(chosen);
          select(current.country);
          submit(input);
        }}
        busy={busy}
      />
    </details>
  );
}
