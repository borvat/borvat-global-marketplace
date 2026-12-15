import { useEffect } from "react";
import { ArrowRight, TriangleAlert } from "lucide-react";
import { LocalLink } from "./local-link";
import { useShop } from "./shop-context";
import { useShopCopy, useShopText } from "./i18n";

export function BuyerRecalls() {
  const { snapshot, adapter, route, link } = useShop();
  const { retry } = useShopText(),
    copy = useShopCopy();
  const enabled =
    !!adapter.refreshRecalls &&
    snapshot.restored &&
    !snapshot.operator &&
    !snapshot.connectionError &&
    route.path !== "/workbench";
  useEffect(() => {
    if (!enabled) return;
    const read = () => {
      if (document.visibilityState !== "hidden") void adapter.refreshRecalls?.();
    };
    read();
    window.addEventListener("focus", read);
    window.addEventListener("pageshow", read);
    document.addEventListener("visibilitychange", read);
    return () => {
      window.removeEventListener("focus", read);
      window.removeEventListener("pageshow", read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [enabled, adapter, route.path]);
  const box = snapshot.recallSummary;
  if (!enabled) return null;
  const id = box?.nextOrderId;
  const show = id && id !== route.orderId;
  if (!show && !snapshot.recallUnavailable) return null;
  return (
    <section
      className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-950"
      data-testid="buyer-recalls"
      aria-label={copy("Terugroepactie")}
    >
      {show && (
        <>
          <p role="status" className="flex flex-1 items-center gap-2 font-bold basis-48">
            <TriangleAlert aria-hidden size={20} className="shrink-0" />
            <span>
              {copy("Ongelezen terugroepmeldingen")}{" "}
              <bdi
                className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-900 px-1.5 text-sm text-white"
                data-testid="buyer-recall-count"
              >
                {box.unread}
              </bdi>
            </span>
          </p>
          <LocalLink
            data-testid="buyer-next-recall"
            className="inline-flex min-h-11 items-center gap-2 font-bold underline underline-offset-4"
            href={link("/bestelling/" + encodeURIComponent(id))}
          >
            {copy("Bekijk de melding")} <ArrowRight size={16} aria-hidden className="bv-forward" />
          </LocalLink>
        </>
      )}
      {snapshot.recallUnavailable && (
        <div className="w-full" role="status">
          {copy("We konden je terugroepmeldingen niet bijwerken.")}{" "}
          <button
            type="button"
            data-testid="retry-recalls"
            className="min-h-11 font-semibold underline underline-offset-4"
            onClick={() => void adapter.refreshRecalls?.()}
          >
            {retry}
          </button>
        </div>
      )}
    </section>
  );
}
