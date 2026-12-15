import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { workspaceView } from "../../../lib/commercial/workspace-view";
import { commerceApi } from "../../../lib/commercial/server-adapter";
import { useShopCopy, useShopLanguage } from "./i18n";

const subscribe = (fn: () => void) => workspaceView?.subscribe(fn) ?? (() => {});
const closed = () => workspaceView?.isClosed() ?? false;

// Remove the entire old view, including order details, form values and portals,
// when the cookie changes account or expires. The API checks every write too.
export function BuyerSessionBoundary({ children }: { children: ReactNode }) {
  const locked = useSyncExternalStore(subscribe, closed, () => false);
  const title = useRef<HTMLHeadingElement>(null);
  const copy = useShopCopy();
  const language = useShopLanguage();
  useEffect(() => {
    if (locked) {
      title.current?.focus();
      return;
    }
    return workspaceView?.observe(() => commerceApi("session"));
  }, [locked]);
  if (!locked) return children;
  return (
    <main
      className="bv"
      data-testid="buyer-session-changed"
      lang={language}
      dir={language === "ar" ? "rtl" : "ltr"}
    >
      <section className="mx-auto my-12 max-w-lg space-y-4 rounded-xl border p-6">
        <ShieldCheck aria-hidden className="text-primary" size={32} />
        <h1 className="text-xl font-bold" ref={title} tabIndex={-1}>
          {copy("Je testsessie is gewijzigd")}
        </h1>
        <p>
          {copy(
            "We hebben dit tabblad afgesloten om je gegevens te beschermen. Open de winkel opnieuw om de huidige sessie te gebruiken.",
          )}
        </p>
        <button
          type="button"
          className="brv-cta"
          data-testid="buyer-reopen"
          onClick={() => window.location.reload()}
        >
          {copy("Winkel opnieuw openen")}
        </button>
      </section>
    </main>
  );
}
