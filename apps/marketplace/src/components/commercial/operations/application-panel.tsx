import { Store } from "lucide-react";
import { commerceApi } from "../../../lib/commercial/server-adapter";
import { countryNames, languageNames, useShopCopy, useShopDate } from "../shop/i18n";
import { useShop } from "../shop/shop-context";

const labels = {
  invited: "Uitgenodigd",
  submitted: "Ter beoordeling",
  changes: "Aanpassing gevraagd",
  accepted: "Aanvraag goedgekeurd",
};
const reasons = {
  company: "Controleer de vestigingsplaats.",
  support: "Controleer de taal van de klantenservice.",
  returns: "Bevestig hoe je retouren afhandelt.",
};
type Step = {
  state: keyof typeof labels;
  version: number;
  at: number | null;
  country: keyof typeof countryNames | null;
  support: "nl" | "de" | "fr" | null;
  reason: keyof typeof reasons | null;
};
export type Application = Step & {
  seller: string;
  company: string;
  name: string;
  shopState: string;
  invited: number;
  mayReview: boolean;
  recent: Step[];
};
type Props = {
  row: Application;
  admin: boolean;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
};

export function ApplicationPanel({ row, admin, run, reload }: Props) {
  const copy = useShopCopy(),
    date = useShopDate();
  const { route } = useShop();
  const editing = !admin && (row.state === "invited" || row.state === "changes");
  const submit = (path: string, body: object) =>
    void run(async () => {
      await commerceApi("applications/" + path, { version: row.version, ...body });
      await reload();
    });
  const suffix = "-" + row.seller;
  const support =
    row.support ?? (route.language === "de" || route.language === "fr" ? route.language : "nl");
  const display = (step: Step) =>
    step.country && step.support
      ? copy(countryNames[step.country]) + " · " + languageNames[step.support]
      : "";
  return (
    <section
      className="op-panel op-enrollment"
      data-testid={"application" + suffix}
      data-state={row.state}
      data-version={row.version}
    >
      <header className="op-section">
        <h2>
          <Store size={18} aria-hidden />
          {copy("Winkelaanvraag")}
        </h2>
        <strong
          className={
            "op-state " +
            (row.state === "accepted" ? "published" : row.state === "invited" ? "draft" : "review")
          }
        >
          {copy(labels[row.state])}
        </strong>
      </header>
      <p className="op-enrollment-id">
        <strong>{copy(row.name)}</strong> · <bdi>{row.company}</bdi>
      </p>
      <small>
        {copy(
          "Alleen voor deze oefening. Gebruik de fictieve winkelgegevens. Er vindt geen juridische controle plaats.",
        )}
      </small>
      {row.reason && (
        <p role="status" className="bv-notice" data-testid={"change-reason" + suffix}>
          {copy(reasons[row.reason])}
        </p>
      )}
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            submit("submit", {
              country: data.get("country"),
              support: data.get("support"),
              returns: data.has("returns"),
              terms: data.has("terms"),
            });
          }}
        >
          <div className="op-fields">
            <label>
              {copy("Land van vestiging")}
              <select
                name="country"
                data-testid="application-country"
                defaultValue={row.country ?? route.country}
              >
                {Object.entries(countryNames).map(([id, name]) => (
                  <option key={id} value={id}>
                    {copy(name)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {copy("Taal van de klantenservice")}
              <select name="support" data-testid="application-language" defaultValue={support}>
                {(["nl", "de", "fr"] as const).map((lang) => (
                  <option key={lang} value={lang}>
                    {languageNames[lang]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="op-consent">
            <input type="checkbox" name="returns" data-testid="application-returns" required />
            {copy("Ik behandel retouren in de werkruimte van deze winkel.")}
          </label>
          <label className="op-consent">
            <input type="checkbox" name="terms" data-testid="application-terms" required />
            {copy("Ik beantwoord klantvragen in de gekozen taal.")}
          </label>
          <button className="brv-cta" data-testid="application-submit" type="submit">
            {copy("Aanvraag indienen")}
          </button>
        </form>
      ) : (
        <div>
          {row.country && (
            <p className="op-proposal">
              {display(row)} · v{row.version}
            </p>
          )}
          {row.mayReview && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                submit("review", {
                  seller: row.seller,
                  decision: "accept",
                  checked: data.has("checked"),
                });
              }}
            >
              <label className="op-consent">
                <input
                  type="checkbox"
                  required
                  name="checked"
                  data-testid={"application-check" + suffix}
                />
                {copy("Ik heb de testgegevens, klantenservice en retourafspraken gecontroleerd.")}
              </label>
              <button type="submit" className="brv-cta" data-testid={"application-accept" + suffix}>
                {copy("Testwinkel toelaten")}
              </button>
              <details>
                <summary>{copy("Aanpassing vragen")}</summary>
                <div className="op-change-reasons">
                  {Object.entries(reasons).map(([reason, label]) => (
                    <button
                      type="button"
                      className="brv-cta-quiet"
                      data-testid={"application-revise-" + reason + suffix}
                      key={reason}
                      onClick={() =>
                        submit("review", { seller: row.seller, decision: "revise", reason })
                      }
                    >
                      {copy(label)}
                    </button>
                  ))}
                </div>
              </details>
            </form>
          )}
          {row.state === "submitted" && !row.mayReview && (
            <p>{copy("Een andere beheerder moet dit beoordelen.")}</p>
          )}
          {row.state === "accepted" && row.shopState === "approved" && (
            <p>
              {copy("Elke aanbieding wordt apart beoordeeld voordat die in de winkel verschijnt.")}
            </p>
          )}
          {row.shopState === "suspended" && <p>{copy("Dit verkopersaccount is opgeschort.")}</p>}
        </div>
      )}
      {row.recent.length > 0 && (
        <details data-testid={"application-history" + suffix}>
          <summary>{copy("Laatste stappen")}</summary>
          <ol>
            {row.recent.map((entry) => (
              <li key={entry.version}>
                <b>
                  {copy(labels[entry.state])} · v{entry.version}
                </b>
                <small>
                  {display(entry)} · {entry.at && date.format(new Date(entry.at))}
                </small>
                {entry.reason && <p>{copy(reasons[entry.reason])}</p>}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
