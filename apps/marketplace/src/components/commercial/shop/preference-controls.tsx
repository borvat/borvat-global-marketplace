import { ClearLists } from "./list-clear";
import { useState } from "react";
import { useShop } from "./shop-context";
import { useShopCopy } from "./i18n";

export function HistoryChoice() {
  const { preferences } = useShop();
  const copy = useShopCopy();
  return (
    <label className="bv-history-choice">
      <input
        type="checkbox"
        checked={preferences.remember}
        disabled={!preferences.ready}
        data-testid="history-opt-in"
        onChange={(event) => preferences.rememberProducts(event.target.checked)}
      />
      <span>
        <strong>{copy("Laatst bekeken producten onthouden")}</strong>
        <small>
          {copy("Maximaal 12 producten in dit tabblad. Als je dit uitzet, wissen we de lijst.")}
        </small>
      </span>
    </label>
  );
}

export function PreferenceControls() {
  const { preferences } = useShop();
  const copy = useShopCopy();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="bv-preferences">
      <HistoryChoice />
      <ClearLists />
      <p role="status">
        {copy("Favorieten")} · {preferences.saved.length}
      </p>
      {preferences.saved.length > 0 &&
        (confirm ? (
          <div>
            <p>{copy("Alle favorieten wissen? Je mandje en bestellingen blijven bewaard.")}</p>
            <div className="bv-preference-actions">
              <button
                type="button"
                className="bv-link"
                data-testid="keep-saved"
                onClick={() => setConfirm(false)}
              >
                {copy("Annuleren")}
              </button>
              <button
                type="button"
                className="bv-link"
                data-testid="confirm-clear-saved"
                onClick={() => {
                  preferences.clearSaved();
                  setConfirm(false);
                }}
              >
                {copy("Alles wissen")}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="bv-link"
            data-testid="clear-saved"
            onClick={() => setConfirm(true)}
          >
            {copy("Favorieten wissen")}
          </button>
        ))}
    </div>
  );
}
