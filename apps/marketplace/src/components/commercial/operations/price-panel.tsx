import { useState } from "react";
import { BadgeEuro, ChevronDown, Clock3 } from "lucide-react";
import type { PriceSheet, PriceCommand, DeclineReason } from "../../../lib/commercial/price-files";
import { useShopCopy, useShopDate } from "../shop/i18n";
import { PriceChanges } from "./price-changes";
import { PriceEditor } from "./price-editor";
import type { OperatorOffer } from "./server-offers";

const states = {
  propose: "Prijsvoorstel in behandeling",
  approve: "Nieuwe prijzen gepubliceerd",
  withdraw: "Prijsvoorstel ingetrokken",
  decline: "Prijsvoorstel afgewezen",
};
const reasons = {
  checkPrice: "Controleer de prijs.",
  checkPack: "Controleer de verpakking.",
  checkStock: "Controleer de voorraadkoppeling.",
  suspension: "Het voorstel is vervallen door de opschorting van de winkel.",
};
type Props = {
  admin: boolean;
  offers: OperatorOffer[];
  sheets: PriceSheet[];
  submit: (input: PriceCommand) => void;
};

function Request({ offers, admin, sheet, submit }: Omit<Props, "sheets"> & { sheet: PriceSheet }) {
  const copy = useShopCopy(),
    date = useShopDate();
  const [reason, select] = useState<DeclineReason | "">("");
  const [checked, confirm] = useState(false);
  const { seller, version, action, lines } = sheet;
  const stamp = new Date(sheet.at);
  const name = offers.find((o) => o.seller === seller)?.seller_name;
  const target = { seller, version };
  return (
    <div
      data-testid={"price-request-" + seller}
      data-state={action}
      className="space-y-3 rounded-xl border bg-slate-50 p-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-bold text-primary">
            {copy(states[action])} · {lines.length}
          </h3>
          <span>
            {copy(name ?? seller)} · <bdi>v{version}</bdi>
          </span>
        </div>
        <time
          dateTime={stamp.toISOString()}
          className="flex items-center gap-1 text-xs text-muted-foreground"
        >
          <Clock3 size={14} aria-hidden className="shrink-0" />
          {date.format(stamp)}
        </time>
      </div>
      {sheet.reason && (
        <p className="font-semibold text-amber-900">{copy(reasons[sheet.reason])}</p>
      )}
      {action === "propose" && (
        <>
          <PriceChanges lines={lines} offers={offers} />
          {!sheet.ready && (
            <p role="status" className="font-semibold text-red-800">
              {copy(
                "Het aanbod is gewijzigd of niet meer beschikbaar. Goedkeuren is niet mogelijk.",
              )}
            </p>
          )}
          {!admin ? (
            <button
              type="button"
              data-testid="price-withdraw"
              className="brv-cta-quiet"
              onClick={() => submit({ ...target, action: "withdraw" })}
            >
              {copy("Voorstel intrekken")}
            </button>
          ) : !sheet.canReview ? (
            <p>{copy("Een andere beheerder moet dit beoordelen.")}</p>
          ) : (
            <>
              {sheet.ready && (
                <>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-5 w-5 shrink-0"
                      data-testid={"price-check-" + seller}
                      checked={checked}
                      onChange={(e) => {
                        confirm(e.target.checked);
                        select("");
                      }}
                    />
                    {copy("Ik heb alle verpakkingen en prijswijzigingen gecontroleerd.")}
                  </label>
                  <button
                    type="button"
                    data-testid={"price-accept-" + seller}
                    disabled={!checked}
                    className="brv-cta"
                    onClick={() => submit({ ...target, action: "approve" })}
                  >
                    {copy("Alle prijzen publiceren")} ({lines.length})
                  </button>
                </>
              )}
              <div className="flex flex-wrap items-end gap-2 border-t pt-3">
                <label className="block min-w-0 font-medium">
                  {copy("Reden voor afwijzing")}
                  <select
                    data-testid={"price-reason-" + seller}
                    value={reason}
                    className="mt-1 block h-11 w-full max-w-full rounded-lg border bg-white px-3"
                    onChange={(e) => {
                      select(e.target.value as DeclineReason | "");
                      confirm(false);
                    }}
                  >
                    <option value="">—</option>
                    {(["checkPrice", "checkPack", "checkStock"] as const).map((r) => (
                      <option value={r} key={r}>
                        {copy(reasons[r])}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  data-testid={"price-decline-" + seller}
                  disabled={!reason}
                  className="brv-cta-quiet"
                  onClick={() => {
                    if (reason) submit({ ...target, action: "decline", reason });
                  }}
                >
                  {copy("Voorstel afwijzen")}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function PricePanel({ admin, offers, sheets, submit }: Props) {
  const copy = useShopCopy();
  const active = sheets.filter((s) => s.action === "propose");
  const eligible = admin
    ? []
    : offers.filter(
        (o) =>
          o.seller_state === "approved" &&
          o.state === "published" &&
          o.supported &&
          !o.productIssue,
      );
  const seller = eligible[0]?.seller;
  if (!eligible.length && !sheets.length) return null;
  const revision = sheets[0]?.version ?? 0;
  const fingerprint = eligible.map((o) => o.id + "/" + o.version).join("|");
  return (
    <section
      className="min-w-0 space-y-3 rounded-xl border border-blue-200 bg-white p-4 text-sm [overflow-wrap:anywhere] sm:p-5"
      data-testid="price-panel"
    >
      <h2 className="flex items-center gap-2 text-lg font-bold text-primary">
        <BadgeEuro size={22} aria-hidden className="shrink-0" />
        {copy(admin ? "Prijsvoorstellen beoordelen" : "Prijzen aanpassen zonder onderbreking")}
        {!!active.length && (
          <span className="rounded-lg bg-blue-50 px-2 text-base">{active.length}</span>
        )}
      </h2>
      <p>{copy("De huidige prijzen blijven zichtbaar tot het hele voorstel is goedgekeurd.")}</p>
      {sheets.map((sheet) => (
        <Request
          key={sheet.seller + "/" + sheet.version}
          sheet={sheet}
          admin={admin}
          submit={submit}
          offers={offers}
        />
      ))}
      {!admin && !!seller && !active.length && (
        <details className="group">
          <summary
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 py-2 font-bold text-white"
            data-testid="price-new"
          >
            {copy("Nieuw prijsvoorstel")}{" "}
            <ChevronDown size={18} aria-hidden className="shrink-0 group-open:rotate-180" />
          </summary>
          <div className="mt-3">
            <PriceEditor
              key={seller + "/" + revision + "/" + fingerprint}
              offers={eligible}
              seller={seller}
              version={revision}
              submit={submit}
            />
          </div>
        </details>
      )}
    </section>
  );
}
