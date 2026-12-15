import { useState } from "react";
import { CheckCircle2, Clock3, Undo2 } from "lucide-react";
import {
  type ReturnNotice,
  type ServiceLine,
  unitCount,
} from "../../../lib/commercial/after-sales";
import type { DemoOrder } from "../../../lib/commercial/demo-adapter";
import { useShopCopy, useShopDate } from "./i18n";
import { ShopDialog } from "./shop-header";
import { useShop } from "./shop-context";

export function NoticeStatus({
  notice,
  lines,
  see,
}: {
  notice: ReturnNotice;
  lines: ServiceLine[];
  see?: () => void;
}) {
  const copy = useShopCopy(),
    date = useShopDate();
  const line = lines.find(
    (item) => item.sellerId === notice.sellerId && item.offerId === notice.offerId,
  );
  if (!line) return null;
  return (
    <section
      className="bv-return bv-return-status"
      data-testid={"notice-" + notice.sellerId}
      aria-label={copy("Retourmelding")}
    >
      <p role="status">
        <Undo2 aria-hidden size={16} />
        <strong>{copy("Retour gemeld")}</strong>
      </p>
      <div>
        {notice.units} × {copy(line.title)}
        <small>
          <bdi>{line.skuId}</bdi> · {copy(line.sellerName)}
        </small>
      </div>
      <p>
        <Clock3 size={15} aria-hidden />
        <time dateTime={notice.requestedAt}>{date.format(new Date(notice.requestedAt))}</time>
      </p>
      {notice.seenAt ? (
        <p data-testid={"seen-" + line.sellerId}>
          <CheckCircle2 size={16} aria-hidden />
          <span>
            {copy("Bekeken door verkoper")} ·{" "}
            <time dateTime={notice.seenAt}>{date.format(new Date(notice.seenAt))}</time>
          </span>
        </p>
      ) : (
        see && (
          <button
            type="button"
            className="brv-cta-quiet"
            data-testid={"see-return-" + line.sellerId}
            onClick={see}
          >
            {copy("Markeer als bekeken")}
          </button>
        )
      )}
      <small>
        {copy("De melding zelf verandert de voorraad niet en start geen terugbetaling.")}
      </small>
    </section>
  );
}

export function ReturnAction({
  lines,
  limits,
  sequential,
  submit,
}: {
  lines: ServiceLine[];
  limits?: { offerId: string; units: number }[];
  sequential?: boolean;
  submit: (offerId: string, units: number) => void | Promise<void>;
}) {
  const copy = useShopCopy();
  const [selected, setSelected] = useState(lines[0]?.offerId),
    [units, setUnits] = useState("1");
  const [error, setError] = useState(""),
    [working, setWorking] = useState(false);
  const line = lines.find((l) => l.offerId === selected);
  if (!line) return null;
  const max = limits
      ? Math.min(unitCount(line), limits.find((x) => x.offerId === line.offerId)?.units ?? 0)
      : unitCount(line),
    qty = Number(units),
    valid = Number.isSafeInteger(qty) && qty >= 1 && qty <= max;
  return (
    <details className="bv-return" data-testid={"request-return-" + line.sellerId}>
      <summary>
        <Undo2 aria-hidden size={16} />
        {copy(limits ? "Nog een retour aanmelden" : "Retour aanmelden")} · {copy(line.sellerName)}
      </summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid || working) return;
          setWorking(true);
          setError("");
          try {
            await submit(line.offerId, qty);
          } catch (err) {
            setError(
              err instanceof Error ? err.message : "Controleer de status van deze bestelling.",
            );
          } finally {
            setWorking(false);
          }
        }}
      >
        <p>
          {copy(
            sequential
              ? "Kies één artikel per retour. Na de terugbetaling kun je de overige stuks aanmelden."
              : "Eén artikel per verkoper in deze test. Kies het aantal losse stuks.",
          )}
        </p>
        <label>
          {copy("Artikel voor retour")}
          <select
            disabled={working}
            value={line.offerId}
            data-testid={"notice-item-" + line.sellerId}
            onChange={(event) => {
              setSelected(event.target.value);
              setUnits("1");
              setError("");
            }}
          >
            {lines.map((item) => (
              <option key={item.offerId} value={item.offerId}>
                {copy(item.title)} · {item.skuId}
              </option>
            ))}
          </select>
        </label>
        <label>
          {copy(limits ? "Nog te retourneren" : "Aantal stuks")} {max > 1 ? `(1–${max})` : "(1)"}
          <input
            type="number"
            disabled={working}
            value={units}
            onChange={(event) => setUnits(event.target.value)}
            min={1}
            max={max}
            inputMode="numeric"
            required
            data-testid={"notice-units-" + line.sellerId}
          />
        </label>
        {!valid && <p role="alert">{copy("Kies een geleverd artikel en een geldig aantal.")}</p>}
        <small>
          {copy("De melding zelf verandert de voorraad niet en start geen terugbetaling.")}
        </small>
        <button
          disabled={!valid || working}
          type="submit"
          className="brv-cta"
          data-testid={"notice-send-" + line.sellerId}
        >
          {copy("Melding bevestigen")}
        </button>
        {error && <p role="alert">{copy(error)}</p>}
      </form>
    </details>
  );
}

export function TestOrderService({ order }: { order: DemoOrder }) {
  const { adapter } = useShop(),
    copy = useShopCopy(),
    date = useShopDate();
  const [confirm, setConfirm] = useState(false),
    [error, setError] = useState("");
  if (!order.checkout) return null;
  if (order.cancelledAt)
    return (
      <p role="status" data-testid="cancelled-at" className="bv-return">
        {copy("Deze bestelling is geannuleerd.")}{" "}
        <time dateTime={order.cancelledAt}>{date.format(new Date(order.cancelledAt))}</time>
      </p>
    );
  if (!order.preparedSellerIds.length)
    return (
      <>
        <button
          className="bv-link mt-4"
          type="button"
          data-testid="cancel-test-order"
          onClick={() => {
            setConfirm(true);
            setError("");
          }}
        >
          {copy("Testbestelling annuleren")}
        </button>
        {confirm && (
          <ShopDialog title={copy("Testbestelling annuleren")} close={() => setConfirm(false)}>
            <div className="bv-cancel">
              <p>{copy("Alle artikelen van deze bestelling annuleren?")}</p>
              <bdi>{order.id}</bdi>
              <button
                className="brv-cta"
                type="button"
                data-testid="keep-test-order"
                onClick={() => setConfirm(false)}
              >
                {copy("Bestelling behouden")}
              </button>
              <button
                className="brv-cta-quiet"
                type="button"
                data-testid="confirm-cancel"
                onClick={() => {
                  try {
                    adapter.cancelTestOrder(order.id);
                    setConfirm(false);
                  } catch (err) {
                    setError(
                      err instanceof Error
                        ? err.message
                        : "Controleer de status van deze bestelling.",
                    );
                  }
                }}
              >
                {copy("Ja, bestelling annuleren")}
              </button>
              {error && <p role="alert">{copy(error)}</p>}
            </div>
          </ShopDialog>
        )}
      </>
    );
  return (
    <>
      {order.preparedSellerIds.map((seller) => {
        const notice = order.returnNotices?.find((n) => n.sellerId === seller);
        const lines = order.lines.filter((line) => line.sellerId === seller);
        return notice ? (
          <NoticeStatus key={seller} notice={notice} lines={lines} />
        ) : (
          <ReturnAction
            key={seller}
            lines={lines}
            submit={(offerId, units) => adapter.requestTestReturn(order.id, offerId, units)}
          />
        );
      })}
    </>
  );
}
