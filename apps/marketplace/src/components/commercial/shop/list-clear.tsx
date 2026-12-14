import { useState } from "react";
import { useShop } from "./shop-context";
import { useShopCopy } from "./i18n";

export function ClearLists() {
  const { shoppingLists: store } = useShop(),
    copy = useShopCopy();
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState("");
  const clear = async () => {
    setBusy(true);
    setFailed("");
    try {
      await store.clear();
      setConfirm(false);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "Actie mislukt");
    } finally {
      setBusy(false);
    }
  };
  if (store.status === "loading") return null;
  const invalid = store.status === "invalid";
  return (
    <section className="space-y-2 text-sm" data-testid="list-privacy">
      <p>
        {copy(
          "Lijstjes en budgetten blijven in deze browser. Iedereen die dit profiel gebruikt, kan ze zien.",
        )}
      </p>
      {invalid && (
        <p role="alert">
          {copy("We kunnen je lijstjes niet lezen. Wis ze alleen als je opnieuw wilt beginnen.")}
        </p>
      )}
      {store.status === "unavailable" && (
        <p role="alert">
          {copy("Je lijstjes konden niet worden opgeslagen. Controleer je browseropslag.")}
        </p>
      )}
      {(invalid || store.lists.length > 0) &&
        (confirm ? (
          <div>
            <p>
              {copy("Alle lijstjes wissen? Je favorieten, mandje en bestellingen blijven bewaard.")}
            </p>
            <div className="bv-preference-actions">
              <button
                type="button"
                className="bv-link"
                disabled={busy}
                onClick={() => {
                  setConfirm(false);
                  setFailed("");
                }}
              >
                {copy("Annuleren")}
              </button>
              <button
                type="button"
                className="bv-link"
                data-testid="list-clear-yes"
                disabled={busy}
                onClick={() => void clear()}
              >
                {copy("Alles wissen")}
              </button>
            </div>
          </div>
        ) : (
          <button
            className="bv-link"
            type="button"
            data-testid="list-clear"
            onClick={() => setConfirm(true)}
          >
            {copy("Alle lijstjes wissen")}
          </button>
        ))}
      {failed && <p role="alert">{copy(failed)}</p>}
    </section>
  );
}
