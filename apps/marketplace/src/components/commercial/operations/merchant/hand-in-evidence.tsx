import { Truck } from "lucide-react";
import type { HandInEvidence } from "../../../../lib/commercial/server-adapter";
import { useMerchant } from "./format";

export function HandInRecord({
  scan,
  earlier = false,
  received = false,
}: {
  scan: HandInEvidence;
  earlier?: boolean;
  received?: boolean;
}) {
  const { t, time } = useMerchant();
  return (
    <div className="md-layout">
      <div
        className="md-handin"
        data-testid={earlier ? "earlier-hand-in-" + scan.round : "return-scan-proof"}
        data-source={scan.source ?? "manual"}
      >
        <div className="md-heading">
          <Truck size={19} aria-hidden />
          {t(scan.source === "carrier" ? "testHandIn" : "testManualHandIn")}
        </div>
        <dl>
          <div>
            <dt>{t("carrierScan")}</dt>
            <dd>
              <time dateTime={new Date(scan.at).toISOString()}>{time(scan.at)}</time>
            </dd>
          </div>
          {scan.reportedAt !== undefined && (
            <div>
              <dt>{t("carrierReported")}</dt>
              <dd>
                <time dateTime={new Date(scan.reportedAt).toISOString()}>
                  {time(scan.reportedAt)}
                </time>
              </dd>
            </div>
          )}
        </dl>
        {scan.review && !received && <p data-testid="return-scan-review">{t("handInCheck")}</p>}
      </div>
    </div>
  );
}
