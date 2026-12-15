import { useMemo, useRef, useState } from "react";
import { ArrowLeft, Info, X } from "lucide-react";
import { defaults, payoutExample } from "../../../../../lib/commercial/payout-example";
import { MerchantFinance } from "../desk";
import { ReceiptTrace } from "../receipt-trace";
import { useMerchant } from "../format";
import { Calculator } from "./calculator";
import { words } from "./words";

// This view has no connection to the signed-in shop. Its examples, references
// and CSV files stay distinct from the current seller's statement and orders.
export function PayoutPractice() {
  const { language, t } = useMerchant();
  const w = words(language);
  const [values, change] = useState(() => defaults(0));
  const [version, reset] = useState(0);
  const [expanded, details] = useState(false);
  const [order, select] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const model = useMemo(() => payoutExample(null, values), [values]);
  const s = model.data.summary;
  function show(next: boolean, key = "") {
    details(next);
    select(key);
    requestAnimationFrame(() => {
      top.current?.focus({ preventScroll: true });
      top.current?.scrollIntoView({ block: "start" });
    });
  }
  return (
    <div className="pv pv-practice" data-testid="practice" tabIndex={-1} ref={top}>
      <div className="md-layout pv-bar">
        <p>
          <Info size={19} aria-hidden />
          {w("standalone")}
        </p>
        {expanded && (
          <button
            type="button"
            className="md-link"
            data-testid="practice-back"
            onClick={() => show(false)}
          >
            <ArrowLeft size={17} aria-hidden />
            {w("back")}
          </button>
        )}
      </div>
      {expanded ? (
        order ? (
          <div className="md-layout">
            <ReceiptTrace s={s} order={order} />
            <button
              type="button"
              className="md-outline"
              data-testid="practice-list"
              onClick={() => show(true)}
            >
              <X size={17} aria-hidden />
              {t("breakdown")}
            </button>
          </div>
        ) : (
          <MerchantFinance s={s} showOrder={(id) => show(true, id)} comparison={model.comparison} />
        )
      ) : (
        <Calculator
          key={version}
          model={model}
          config={values}
          change={change}
          details={() => show(true)}
          reset={() => {
            change(defaults(0));
            reset((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}
