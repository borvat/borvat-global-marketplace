import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, useRef } from "react";
import { Trash2, Minus, Plus, ShoppingBag, ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatEur, productImage } from "@/lib/format";
import { useVerifiedBuyer, announceBasketChange } from "@/hooks/use-verified-buyer";
import { readCart, changeItem } from "@/lib/catalog/basket-actions";
import { availableLine, published, type CartEntry } from "@/lib/catalog/buyer-cart";
import { IsolatedBuyerApplication } from "../components/commercial/application-provider";
import { ISOLATED_COMMERCE } from "../lib/commercial/runtime-mode";

export const Route = createFileRoute("/cart")({
  head: () => ({
    meta: [
      { title: "Winkelmandje — Borvat" },
      { name: "description", content: "Bekijk je winkelmandje op Borvat." },
      { property: "og:title", content: "Winkelmandje — Borvat" },
      { property: "og:description", content: "Bekijk je gekozen producten." },
    ],
  }),
  component: CartPage,
});

type Cart = Awaited<ReturnType<typeof readCart>>;
const base = "mx-auto max-w-4xl px-4 py-8";
const step =
  "flex h-10 w-10 items-center justify-center rounded-xl border hover:bg-muted disabled:opacity-40";
function CartPage() {
  return ISOLATED_COMMERCE ? <IsolatedBuyerApplication /> : <LegacyCartPage />;
}
function LegacyCartPage() {
  const buyer = useVerifiedBuyer();
  if (buyer.phase !== "ready")
    return (
      <div className={base}>
        <h1 className="mb-3 text-2xl font-bold">Winkelmandje</h1>
        {buyer.phase === "loading" ? (
          <p role="status">Laden…</p>
        ) : buyer.phase === "unavailable" ? (
          <p role="alert">Je account kon niet worden gecontroleerd. Probeer het later opnieuw.</p>
        ) : (
          <>
            <p className="mb-4">Log in om je winkelmandje te bekijken.</p>
            <Link
              to="/auth"
              search={{ next: "/cart" }}
              className="inline-block rounded-xl bg-brand px-4 py-3 text-brand-foreground"
            >
              Inloggen
            </Link>
          </>
        )}
      </div>
    );
  return <Basket key={buyer.id} userId={buyer.id} />;
}
function Basket({ userId }: { userId: string }) {
  const [result, set] = useState<Cart | null>(null);
  const [revision, reload] = useState(0);
  const [busy, working] = useState(false);
  const [error, warn] = useState("");
  const [failed, fail] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    let active = true;
    fail(false);
    void readCart(supabase, userId)
      .then((cart) => {
        if (active) set(cart);
      })
      .catch(() => {
        if (active) {
          set(null);
          fail(true);
        }
      })
      .finally(() => {
        if (active) {
          lock.current = false;
          working(false);
        }
      });
    return () => {
      active = false;
    };
  }, [userId, revision]);
  async function update(line: CartEntry, quantity: number) {
    if (lock.current) return;
    lock.current = true;
    working(true);
    warn("");
    try {
      await changeItem(supabase, userId, line, quantity);
      announceBasketChange();
    } catch {
      warn("De wijziging kon niet worden bevestigd. Controleer de actuele aantallen en prijzen.");
    } finally {
      reload((v) => v + 1);
    }
  }
  return (
    <div className={base}>
      <h1 className="mb-3 text-2xl font-bold">Winkelmandje</h1>
      {error && (
        <p role="alert" className="mb-4 rounded-xl border p-4">
          {error}
        </p>
      )}
      {failed ? (
        <div role="alert">
          Het winkelmandje kan niet worden opgehaald.
          <button
            type="button"
            className="ms-2 font-bold underline"
            onClick={() => reload((v) => v + 1)}
          >
            Opnieuw proberen
          </button>
        </div>
      ) : !result ? (
        <p role="status">Producten ophalen…</p>
      ) : !result.rows.length ? (
        <div className="space-y-4 rounded-xl border bg-card p-8 text-center">
          <ShoppingBag aria-hidden className="mx-auto h-12 w-12 text-muted-foreground" />
          <p>Je winkelmandje is leeg.</p>
          <Link to="/" className="inline-block font-bold text-brand hover:underline">
            Verder winkelen
          </Link>
        </div>
      ) : (
        <>
          <p role="status" className="mb-4 text-sm text-muted-foreground">
            {result.summary.count} artikel{result.summary.count !== 1 ? "en" : ""}
          </p>
          <div aria-busy={busy} className="grid gap-4 md:grid-cols-3">
            <ul className="space-y-3 md:col-span-2">
              {result.rows.map((row) => {
                const product = published(row.products) ? row.products : null;
                const title = product?.title || "Artikel niet meer beschikbaar";
                return (
                  <li key={row.id} className="flex flex-wrap gap-3 rounded-2xl border bg-card p-4">
                    {product && (
                      <img
                        src={productImage(product.image_url, product.id)}
                        alt=""
                        className="h-20 w-20 rounded-lg object-contain"
                      />
                    )}
                    <div className="flex-1 min-w-[8rem] space-y-1">
                      {product ? (
                        <Link
                          to="/product/$id"
                          params={{ id: product.id }}
                          className="break-words font-bold hover:underline"
                        >
                          {title}
                        </Link>
                      ) : (
                        <strong>{title}</strong>
                      )}
                      {product && <p>{formatEur(product.price_cents)} per stuk</p>}
                      {!availableLine(row) && (
                        <p className="text-sm font-bold text-destructive">
                          {product
                            ? `Nog ${product.stock} beschikbaar. Pas het aantal aan.`
                            : "Verwijder dit artikel om je mandje bij te werken."}
                        </p>
                      )}
                    </div>
                    <div className="flex w-full items-center gap-2">
                      <button
                        type="button"
                        disabled={busy || !product || row.quantity <= 1}
                        className={step}
                        aria-label={"Verminder aantal " + title}
                        onClick={() => update(row, row.quantity - 1)}
                      >
                        <Minus size={16} aria-hidden />
                      </button>
                      <b className="px-1">{row.quantity}</b>
                      <button
                        type="button"
                        disabled={busy || !product || row.quantity >= product.stock}
                        className={step}
                        aria-label={"Verhoog aantal " + title}
                        onClick={() => update(row, row.quantity + 1)}
                      >
                        <Plus size={16} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={step + " ms-auto"}
                        aria-label={"Verwijder " + title}
                        disabled={busy}
                        onClick={() => update(row, 0)}
                      >
                        <Trash2 size={17} aria-hidden />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <aside className="h-fit space-y-3 rounded-2xl border bg-card p-4">
              <h2 className="text-lg font-bold">Overzicht</h2>
              <div className="flex flex-wrap justify-between gap-2">
                <span>Beschikbare artikelen</span>
                <strong data-testid="cart-subtotal">{formatEur(result.summary.subtotal)}</strong>
              </div>
              {result.summary.unavailable > 0 && (
                <p className="text-sm">Regels buiten dit bedrag · {result.summary.unavailable}</p>
              )}
              <p className="text-sm text-muted-foreground">
                Verzendkosten zijn nog niet vastgesteld. Je mandje reserveert geen voorraad.
              </p>
              <p className="border-t pt-3 font-semibold">Afrekenen is tijdelijk uitgeschakeld.</p>
              <Link
                to="/"
                className="flex items-center justify-center gap-2 rounded-xl bg-brand px-4 py-3 font-semibold text-brand-foreground"
              >
                Verder winkelen <ArrowRight size={17} aria-hidden />
              </Link>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
