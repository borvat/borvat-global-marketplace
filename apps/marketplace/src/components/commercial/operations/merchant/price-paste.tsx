import { useState } from "react";
import { ClipboardPaste } from "lucide-react";
import { displayCode } from "../../../../lib/commercial/merchant-stock";
import { pastePrices } from "../../../../lib/commercial/price-paste";
import type { PriceLine } from "../../../../lib/commercial/price-files";
import { useShopCopy } from "../../shop/i18n";
import type { OperatorOffer } from "../server-offers";
import { useMerchant } from "./format";
export function PricePaste({
  seller,
  offers,
  ready,
}: {
  seller: string;
  offers: OperatorOffer[];
  ready: (lines: PriceLine[]) => void;
}) {
  const { t } = useMerchant(),
    copy = useShopCopy();
  const [value, setValue] = useState("");
  const [failed, report] = useState<Exclude<ReturnType<typeof pastePrices>, { lines: unknown }>>();
  function apply() {
    const result = pastePrices(value, seller, offers);
    if ("error" in result) return report(result);
    ready(result.lines);
  }
  const first = offers.find((o) => o.gtin);
  const code = first?.gtin ? displayCode(first.gtin) : offers[0]?.sku;
  return (
    <details className="md-paste">
      <summary data-testid="paste-open">
        <ClipboardPaste size={18} aria-hidden />
        {t("paste")}
      </summary>
      <label>
        {t("pasteHint")}
        <textarea
          dir="ltr"
          data-testid="paste-list"
          spellCheck={false}
          rows={4}
          maxLength={16385}
          placeholder={code + "\t19,95"}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            report(undefined);
          }}
        />
      </label>
      {failed && (
        <p role="alert" data-testid="paste-error">
          {failed.row ? copy("Rij") + " " + failed.row + " · " : ""}
          {t(failed.error)}
        </p>
      )}
      <button
        type="button"
        className="brv-cta"
        disabled={!value.trim()}
        data-testid="paste-review"
        onClick={apply}
      >
        {t("pasteReview")}
      </button>
    </details>
  );
}
