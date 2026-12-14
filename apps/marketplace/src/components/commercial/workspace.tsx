import { localDelivery } from "../../lib/commercial/local-delivery";
import { DeliveryReview } from "./operations/delivery-review";
import { ReviewPanel } from "./operations/review-panel";
import { LocalLink } from "./shop/local-link";
import { useContext, useState, useSyncExternalStore } from "react";
import { ArrowLeft, CheckCircle2, Store, RotateCcw } from "lucide-react";
import { operations } from "../../lib/commercial/operations";
import type { CommercialDemoAdapter } from "../../lib/commercial/demo-adapter";
import { ShopContext } from "./shop/shop-context";
import { useShopCopy, useShopText } from "./shop/i18n";
import { MarketControls, Wordmark, ShopDialog } from "./shop/shop-header";
import { OffersPanel, OfferHistory } from "./operations/offers";
import { Overview, RequestList, type Command } from "./operations/orders";
import { BuyerPreview, type BuyerTab } from "./operations/buyer-preview";

type View = "Koper" | "Verkoper" | "Beheer";
const views: View[] = ["Koper", "Verkoper", "Beheer"];
const titles = {
  Koper: "Kopersweergave",
  Verkoper: "Verkoperscentrum",
  Beheer: "Marktplaatsbeheer",
};

export function OperationsHeader() {
  const shop = useContext(ShopContext),
    copy = useShopCopy();
  return (
    <header className="op-top">
      <div className="bv-shell">
        {shop ? <Wordmark /> : <b>BORVAT</b>}
        <span className="op-demo">
          {copy(shop?.snapshot.mode === "connected-test" ? "TESTSERVER" : "LOKALE DEMO")}
        </span>
        {shop && (
          <>
            <MarketControls />
            <LocalLink className="bv-link" href={shop.link("/")}>
              <ArrowLeft size={17} className="bv-forward" />
              {copy("Naar de winkel")}
            </LocalLink>
          </>
        )}
      </div>
    </header>
  );
}

export function CommercialWorkspace({
  adapter,
  initialView = "Koper",
  initialBuyerTab = "Producten",
  embeddedBuyer = false,
  buyerNavigation,
}: {
  adapter: CommercialDemoAdapter;
  initialView?: View;
  initialBuyerTab?: BuyerTab;
  embeddedBuyer?: boolean;
  buyerNavigation?: (tab: BuyerTab) => void;
}) {
  const data = useSyncExternalStore(
    adapter.subscribe,
    adapter.getSnapshot,
    adapter.getServerSnapshot,
  );
  const copy = useShopCopy(),
    t = useShopText(),
    shop = useContext(ShopContext);
  const [view, setView] = useState<View>(embeddedBuyer ? "Koper" : initialView);
  const [buyerTab, setBuyerTab] = useState(initialBuyerTab);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState({ error: false, text: "" });
  const [seller, setSeller] = useState(data.offers[0]?.sellerId ?? "");
  const stores = [...new Map(data.offers.map((o) => [o.sellerId, o.sellerName]))];
  const admin = view === "Beheer",
    sellerId = view === "Verkoper" ? seller : undefined;
  const activity = operations(data, sellerId ?? null);
  const clear = () => setMessage({ error: false, text: "" });
  const act: Command = (text, run) => {
    try {
      run();
      setMessage({ text, error: false });
    } catch (cause) {
      setMessage({
        text: cause instanceof Error ? cause.message : "Het voorbeeld kon niet worden bijgewerkt.",
        error: true,
      });
    }
  };
  const Container = embeddedBuyer ? "div" : "main";
  return (
    <div className="ops">
      {!embeddedBuyer && <OperationsHeader />}
      <Container className="bv-shell op-main">
        {!embeddedBuyer && (
          <nav aria-label={copy("Voorbeeldweergaven")} className="op-tabs">
            {views.map((name) => (
              <button
                type="button"
                key={name}
                data-testid={"ops-role-" + name}
                aria-pressed={name === view}
                onClick={() => {
                  setView(name);
                  clear();
                }}
              >
                {copy(name)}
              </button>
            ))}
          </nav>
        )}
        <div className="op-heading">
          <div>
            <h1 tabIndex={-1}>{copy(titles[view])}</h1>
            <p>
              {copy("Fictieve gegevens. Een andere weergave verandert je toegangsrechten niet.")}
            </p>
          </div>
          {sellerId && (
            <label className="op-store">
              <Store size={20} aria-hidden />
              <select
                aria-label={copy("Voorbeeldwinkel (geen accountwissel)")}
                data-testid="ops-seller"
                value={sellerId}
                onChange={(e) => {
                  setSeller(e.target.value);
                  clear();
                }}
              >
                {stores.map(([id, name]) => (
                  <option key={id} value={id}>
                    {copy(name)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {data.storageStatus === "unavailable" && (
          <p role="alert" className="op-feedback is-error">
            {copy(
              "Browseropslag is niet beschikbaar of opslaan is mislukt. Nieuwe testbestellingen worden niet bevestigd.",
            )}
          </p>
        )}
        {message.text && (
          <p
            role={message.error ? "alert" : "status"}
            className={"op-feedback" + (message.error ? " is-error" : "")}
          >
            {!message.error && <CheckCircle2 size={18} aria-hidden />}
            {copy(message.text)}
          </p>
        )}
        {view === "Koper" ? (
          <BuyerPreview
            data={data}
            adapter={adapter}
            act={act}
            tab={buyerTab}
            selectTab={buyerNavigation ?? setBuyerTab}
          />
        ) : (
          <>
            <Overview activity={activity} admin={admin} />
            {adapter.reviewDelivery && (
              <DeliveryReview
                key={"rate-" + (sellerId ?? "admin")}
                rows={localDelivery(data.offers, data.deliveryActions ?? []).rows.filter(
                  (row) => admin || row.sellerId === sellerId,
                )}
                admin={admin}
                local
                submit={(command) =>
                  act("", () => {
                    try {
                      adapter.reviewDelivery!({ role: admin ? "admin" : "seller", command });
                    } catch (error) {
                      if (error instanceof Error && error.message.includes("DELIVERY_"))
                        throw Error(
                          "De wijziging is niet opgeslagen. Open de verzendtarieven opnieuw.",
                        );
                      throw error;
                    }
                  })
                }
              />
            )}

            {admin && adapter.moderateFeedback && data.feedback?.length ? (
              <ReviewPanel
                queue={{
                  items: data.feedback,
                  pending: data.feedback.filter((r) => r.status === "pending").length,
                  total: data.feedback.length,
                  page: 1,
                  pages: 1,
                }}
                decide={(r, decision) =>
                  act("Review bijgewerkt", () =>
                    adapter.moderateFeedback!(r.id, r.status, decision),
                  )
                }
              />
            ) : null}
            <div key={sellerId ?? "admin"} className="op-layout">
              <OffersPanel activity={activity} adapter={adapter} admin={admin} act={act} />
              <div className="op-side">
                <RequestList
                  orders={activity.orders}
                  adapter={adapter}
                  act={act}
                  sellerId={sellerId}
                  title={copy(admin ? "Alle demo-aanvragen" : "Aanvragen voor deze winkel")}
                />
                <OfferHistory activity={activity} />
              </div>
            </div>
          </>
        )}
        <footer className="op-bottom">
          <p>
            {copy(
              "Alleen artikelwaarde zonder verzendkosten. Geen betaling, voorraadreservering, factuur of verzending.",
            )}
          </p>
          {shop && (
            <LocalLink className="bv-link" href={shop.link("/discover")}>
              {t.backToShop}
            </LocalLink>
          )}
          {!embeddedBuyer && (
            <button
              type="button"
              className="bv-link"
              data-testid="reset-preview"
              onClick={() => setConfirm(true)}
            >
              <RotateCcw size={15} />
              {copy("Demo herstellen")}
            </button>
          )}
        </footer>
        {confirm && (
          <ShopDialog title={copy("Demo herstellen")} close={() => setConfirm(false)}>
            <p>
              {copy(
                "Hiermee wis je het testmandje, de lokale aanvragen en alle prijswijzigingen in deze browser.",
              )}
            </p>
            <div className="op-tools">
              <button type="button" className="brv-cta-quiet" onClick={() => setConfirm(false)}>
                {copy("Annuleren")}
              </button>
              <button
                type="button"
                className="brv-cta"
                data-testid="reset-confirm"
                onClick={() => {
                  setConfirm(false);
                  act("Demo hersteld", () => {
                    adapter.reset();
                    setBuyerTab("Producten");
                    setSeller(data.offers[0]?.sellerId ?? "");
                  });
                }}
              >
                {copy("Demo herstellen")}
              </button>
            </div>
          </ShopDialog>
        )}
      </Container>
    </div>
  );
}
