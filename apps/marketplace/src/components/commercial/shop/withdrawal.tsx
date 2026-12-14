import { useRef, useState, type RefObject } from "react";
import { CheckCircle2, Download, FileCheck2 } from "lucide-react";
import {
  commerceApi,
  type ServerOrder,
  type WithdrawalEntry,
  type WithdrawalItem,
} from "../../../lib/commercial/server-adapter";
import { useShopCopy, useShopDate, useShopLanguage } from "./i18n";

type Portion = ServerOrder["portions"][number];
type Props = {
  order: ServerOrder;
  portion: Portion;
  operator: boolean;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
};
const unavailable =
  "We kunnen de bevestiging nu niet ophalen. Controleer de bestelling voordat je opnieuw probeert.";
const path = (id: string) => "orders/" + id + "/";
const cid = (id: string) => "confirmation-" + id;
async function save(order: string, entry: WithdrawalEntry) {
  const result = await commerceApi<{ id: string; message: string; sha256: string }>(
    path(order) + "withdrawal-receipt",
    { id: entry.id },
  );
  if (
    result.id !== entry.id ||
    !entry.sha256 ||
    typeof result.message !== "string" ||
    !crypto.subtle
  )
    throw Error(unavailable);
  const bytes = new TextEncoder().encode(result.message);
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  if (hash !== entry.sha256 || hash !== result.sha256) throw Error(unavailable);
  const url = URL.createObjectURL(new Blob([bytes], { type: "message/rfc822" }));
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "BORVAT-" + entry.id + ".eml";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
function Lines({ order, items }: { order: ServerOrder; items: WithdrawalItem[] }) {
  const copy = useShopCopy();
  const quantities = new Map(items.map((x) => [x.offerId, x.units]));
  return (
    <ul className="divide-y divide-border">
      {order.lines.map((item) => {
        const { offerId } = item;
        const units = quantities.get(offerId);
        if (!units) return null;
        return (
          <li key={offerId} className="flex items-start gap-2 py-2">
            <bdi dir="ltr" className="shrink-0 whitespace-nowrap font-bold tabular-nums">
              {units} ×
            </bdi>
            <div className="min-w-0">
              <span className="font-medium">{copy(item.title)}</span>
              {item.variant && (
                <span className="text-muted-foreground"> · {copy(item.variant)}</span>
              )}
              <bdi className="block text-xs text-muted-foreground" dir="ltr">
                {item.skuId}
              </bdi>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Confirmation({ order, entry, operator, run, reload }: Props & { entry: WithdrawalEntry }) {
  const copy = useShopCopy(),
    date = useShopDate();
  const status = entry.seenAt
    ? entry.seenBy === "seller"
      ? "Bekeken door verkoper"
      : "Bekeken door beheer"
    : "Nog niet bekeken";
  const seen = async () => {
    await commerceApi(path(order.id) + "withdrawal-seen", { id: entry.id });
    await reload();
  };
  return (
    <section
      data-testid={"withdrawal-" + entry.revision}
      className="space-y-2 rounded-xl border border-border bg-surface p-3 text-sm [overflow-wrap:anywhere]"
    >
      <h4
        className="flex items-center gap-2 font-bold text-primary"
        id={cid(entry.id)}
        tabIndex={-1}
      >
        <CheckCircle2 className="shrink-0" size={18} aria-hidden />
        {copy("Herroeping ontvangen")}
      </h4>
      <time className="block" dateTime={entry.receivedAt}>
        {date.format(new Date(entry.receivedAt))}
      </time>
      <Lines order={order} items={entry.items} />
      <p className="text-xs text-muted-foreground">
        {copy("Ontvangstnummer")} ·{" "}
        <bdi className="font-mono" dir="ltr">
          {entry.id}
        </bdi>
      </p>
      <p className="text-xs font-medium" data-testid="withdrawal-ack">
        {copy(status)}
        {entry.seenAt && (
          <>
            {" "}
            · <time dateTime={entry.seenAt}>{date.format(new Date(entry.seenAt))}</time>
          </>
        )}
      </p>
      {operator ? (
        !entry.seenAt && (
          <button
            type="button"
            className="brv-cta-quiet"
            data-testid="withdrawal-seen"
            onClick={() => void run(seen)}
          >
            {copy("Markeer als bekeken")}
          </button>
        )
      ) : (
        <>
          <button
            type="button"
            data-testid="save-withdrawal"
            className="inline-flex min-h-11 items-center gap-2 text-start font-semibold text-primary underline underline-offset-2"
            onClick={() => void run(() => save(order.id, entry))}
          >
            <Download size={16} aria-hidden className="shrink-0" />
            <span className="min-w-0">{copy("Ontvangstbevestiging bewaren (.eml)")}</span>
            <bdi className="shrink-0 whitespace-nowrap rounded bg-white p-1 text-xs uppercase">
              {entry.language}
            </bdi>
          </button>
          <p className="text-xs text-muted-foreground">
            {copy("Testbericht op dit apparaat. Open het bestand met een mailprogramma.")}
          </p>
        </>
      )}
    </section>
  );
}
type Pane = "select" | "review";
function Options({
  order,
  portion,
  run,
  reload,
  form,
}: Props & { form: NonNullable<Portion["withdrawals"]> }) {
  const copy = useShopCopy(),
    language = useShopLanguage();
  const [selection, choose] = useState<Record<string, string>>({});
  const [step, setStep] = useState<Pane>("select");
  const [error, setError] = useState("");
  const notice = useRef<HTMLHeadingElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  const remaining = form.remaining ?? [];
  const selected = remaining.filter((x) => Object.hasOwn(selection, x.offerId));
  const items = selected.map((x) => ({ offerId: x.offerId, units: Number(selection[x.offerId]) }));
  const within = (n: number, max: number) => Number.isSafeInteger(n) && n > 0 && n <= max;
  const valid = items.length > 0 && items.every(({ units }, i) => within(units, selected[i].units));
  if (!remaining.length) return null;
  const change = (offerId: string, value?: string) => {
    const changed = { ...selection };
    if (value !== undefined) changed[offerId] = value;
    else delete changed[offerId];
    choose(changed);
  };
  function page(next: Pane, ref: RefObject<HTMLElement | null>) {
    setStep(next);
    setError("");
    requestAnimationFrame(() => ref.current?.focus());
  }
  const submit = async () => {
    if (!valid || step !== "review") return;
    setError("");
    try {
      const receipt = await commerceApi<WithdrawalEntry>(path(order.id) + "withdraw", {
        sellerId: portion.sellerId,
        language,
        items,
        revision: form.revision,
      });
      await reload();
      requestAnimationFrame(() => document.getElementById(cid(receipt.id))?.focus());
    } catch (e) {
      setError(e instanceof Error ? e.message : unavailable);
    }
  };
  return (
    <details
      className="rounded-xl border border-border bg-white px-3 text-sm [overflow-wrap:anywhere]"
      data-testid={"withdraw-" + portion.sellerId}
    >
      <summary className="cursor-pointer py-3 font-bold text-primary">
        <FileCheck2 aria-hidden size={17} className="me-1.5 inline" />
        {copy("Overeenkomst herroepen")}
      </summary>
      <div className="space-y-3 pb-3">
        {step === "select" ? (
          <>
            <p>
              {copy(
                "Je kunt voor één of meer artikelen herroepen zonder eerst toestemming te vragen. Je ontvangt meteen een bevestiging in je bestelling.",
              )}
            </p>
            <fieldset>
              <legend className="font-semibold">
                {copy("Kies artikelen en het aantal stuks.")}
              </legend>
              {remaining.length > 1 && (
                <button
                  className="min-h-10 font-semibold text-primary underline underline-offset-2"
                  type="button"
                  data-testid="withdraw-everything"
                  onClick={() =>
                    choose(
                      selected.length === remaining.length
                        ? {}
                        : Object.fromEntries(remaining.map((x) => [x.offerId, String(x.units)])),
                    )
                  }
                >
                  {copy(
                    selected.length === remaining.length
                      ? "Selectie wissen"
                      : "Alle resterende artikelen",
                  )}
                </button>
              )}
              <div className="divide-y divide-border">
                {remaining.map(({ offerId, units }) => {
                  const line = order.lines.find((l) => l.offerId === offerId);
                  if (!line) return null;
                  const checked = Object.hasOwn(selection, offerId);
                  const invalid = checked && !within(Number(selection[offerId]), units);
                  const reason = "withdraw-units-error-" + order.id + "-" + offerId;
                  return (
                    <div
                      key={offerId}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <label className="flex min-h-11 min-w-0 flex-1 basis-44 cursor-pointer items-start gap-2 py-1">
                        <input
                          className="mt-0.5 size-4 shrink-0"
                          type="checkbox"
                          data-testid={"withdraw-item-" + offerId}
                          checked={checked}
                          onChange={() => change(offerId, checked ? undefined : String(units))}
                        />
                        <span>
                          {copy(line.title)}
                          {line.variant && <> · {copy(line.variant)}</>}
                          <bdi className="block text-xs text-muted-foreground" dir="ltr">
                            {line.skuId}
                          </bdi>
                        </span>
                      </label>
                      {checked && (
                        <label className="flex flex-wrap items-center gap-2 text-xs">
                          <span>
                            {copy("Aantal stuks")} <bdi dir="ltr">(1–{units})</bdi>
                            <span className="sr-only"> · {copy(line.title)}</span>
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            className="h-11 w-20 rounded-lg border border-input bg-background px-2 text-base"
                            min={1}
                            max={units}
                            data-testid={"withdraw-units-" + offerId}
                            aria-invalid={invalid}
                            aria-describedby={invalid ? reason : undefined}
                            value={selection[offerId]}
                            onChange={(e) => change(offerId, e.currentTarget.value)}
                          />
                        </label>
                      )}
                      {invalid && (
                        <p
                          className="basis-full text-xs font-medium text-red-800"
                          role="alert"
                          id={reason}
                        >
                          {copy("Kies een heel aantal binnen het aangegeven bereik.")}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </fieldset>
            <button
              type="button"
              className="brv-cta-quiet"
              data-testid="withdraw-next"
              disabled={!valid}
              ref={trigger}
              onClick={() => page("review", notice)}
            >
              {copy("Herroeping controleren")}
            </button>
          </>
        ) : (
          <>
            <h4 ref={notice} tabIndex={-1} className="font-bold">
              {copy("Je herroept de aankoop van deze artikelen.")}
            </h4>
            <p className="text-xs">
              {copy(
                order.lines.find((l) => l.sellerId === portion.sellerId)?.sellerName ??
                  portion.sellerId,
              )}{" "}
              · <bdi dir="ltr">{order.id}</bdi>
            </p>
            <Lines order={order} items={items} />
            <p>
              {copy(
                "Dit is een test. De bevestiging blijft hier beschikbaar. Er wordt geen e-mail verstuurd.",
              )}
            </p>
            {error && (
              <p className="rounded-lg bg-amber-50 p-2 text-amber-950" role="alert">
                {copy(error)}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={!valid}
                onClick={() => void run(submit)}
                data-testid="withdraw-confirm"
                className="brv-cta"
              >
                {copy("Herroeping bevestigen")}
              </button>
              <button
                type="button"
                onClick={() => page("select", trigger)}
                data-testid="withdraw-back"
                className="brv-cta-quiet"
              >
                {copy("Terug naar de selectie")}
              </button>
            </div>
          </>
        )}
        <p className="text-xs text-muted-foreground">
          {copy("De retourzending en eventuele terugbetaling worden apart verwerkt.")}
        </p>
      </div>
    </details>
  );
}
export function WithdrawalPanel(props: Props) {
  const form = props.portion.withdrawals;
  if (!form) return null;
  return (
    <div className="space-y-3" data-testid={"withdrawals-" + props.portion.sellerId}>
      {form.entries
        .slice()
        .reverse()
        .map((entry) => (
          <Confirmation key={entry.id} entry={entry} {...props} />
        ))}
      {!props.operator && <Options key={form.revision} {...props} form={form} />}
    </div>
  );
}
