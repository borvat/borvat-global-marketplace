import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Search, ShoppingCart, User, Menu, Store, Heart, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useVerifiedBuyer, basketChange } from "@/hooks/use-verified-buyer";
import { BorvatMark } from "./commercial/shop/brand";

export function SiteHeader() {
  const { id: userId } = useVerifiedBuyer();
  const [counts, setCounts] = useState<{ owner: string; cart: number; wishlist: number } | null>(
    null,
  );
  const cartCount = counts && counts.owner === userId ? counts.cart : 0;
  const wishlistCount = counts && counts.owner === userId ? counts.wishlist : 0;
  const [q, setQ] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    setCounts(null);
    if (!userId) return;
    let revision = 0;
    function load() {
      if (!userId) return;
      const current = ++revision;
      void Promise.all([
        supabase.from("cart_items").select("quantity").eq("user_id", userId),
        supabase
          .from("wishlist_items")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId),
      ])
        .then(([cart, wishlist]) => {
          if (current !== revision) return;
          setCounts({
            owner: userId,
            cart: cart.error ? 0 : (cart.data?.reduce((sum, r) => sum + r.quantity, 0) ?? 0),
            wishlist: wishlist.error ? 0 : (wishlist.count ?? 0),
          });
        })
        .catch(() => {
          if (current === revision) setCounts(null);
        });
    }
    load();
    window.addEventListener(basketChange, load);
    return () => {
      ++revision;
      window.removeEventListener(basketChange, load);
    };
  }, [userId]);

  return (
    <header className="bg-brand text-brand-foreground sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-3 py-2 flex items-center gap-3">
        <Link
          to="/"
          className="flex shrink-0 items-center rounded-lg bg-white px-2 py-1.5 text-brand [--bv-spark:#d83935] [&_svg]:h-auto [&_svg]:w-20 sm:[&_svg]:w-28"
          aria-label="Borvat home"
        >
          <BorvatMark />
        </Link>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) navigate({ to: "/search", search: { q } });
          }}
          className="flex min-w-0 flex-1 rounded-lg bg-white shadow-sm focus-within:ring-2 focus-within:ring-white"
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Product zoeken"
            placeholder="Waar ben je naar op zoek?"
            className="min-w-0 flex-1 rounded-s-lg px-3 py-2 text-foreground text-sm outline-none"
          />
          <button
            type="submit"
            className="flex items-center rounded-e-lg bg-accent-yellow px-3 font-bold text-accent-foreground"
            aria-label="Zoeken"
          >
            <Search className="w-5 h-5" />
          </button>
        </form>

        <nav aria-label="Mijn BORVAT" className="hidden lg:flex items-center gap-4 text-sm">
          {userId ? (
            <>
              <Link to="/account" className="flex items-center gap-1 hover:underline">
                <User className="w-4 h-4" /> Account
              </Link>
              <Link to="/wishlist" className="flex items-center gap-1 hover:underline relative">
                <Heart className="w-4 h-4" /> Verlanglijstje
                {wishlistCount > 0 && (
                  <span className="absolute -top-2 -right-2 bg-accent-yellow text-accent-foreground text-xs rounded-full w-4 h-4 flex items-center justify-center font-bold">
                    {wishlistCount}
                  </span>
                )}
              </Link>
            </>
          ) : (
            <Link to="/auth" className="flex items-center gap-1 hover:underline">
              <User className="w-4 h-4" /> Inloggen
            </Link>
          )}
          <Link to="/seller" className="flex items-center gap-1 hover:underline">
            <Store className="w-4 h-4" /> Verkopen
          </Link>
          <Link
            to="/cart"
            className="relative flex min-h-9 min-w-9 items-center justify-center gap-1 hover:underline"
            aria-label={`Winkelmandje (${cartCount})`}
          >
            <ShoppingCart aria-hidden className="w-5 h-5" />
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-1 bg-accent-yellow text-accent-foreground text-xs rounded-full min-w-5 px-1 h-5 flex items-center justify-center font-bold">
                {cartCount}
              </span>
            )}
          </Link>
        </nav>

        <button
          className="lg:hidden p-2"
          onClick={() => setMobileMenu(!mobileMenu)}
          aria-label="Menu"
          aria-expanded={mobileMenu}
          aria-controls={mobileMenu ? "borvat-mobile-menu" : undefined}
        >
          <Menu className="w-6 h-6" />
        </button>
      </div>

      {mobileMenu && (
        <nav
          aria-label="Mijn BORVAT"
          id="borvat-mobile-menu"
          className="lg:hidden border-t border-white/10 bg-brand/95 px-3 py-2 space-y-2 text-sm"
          onKeyDown={(e) => {
            if (e.key === "Escape") setMobileMenu(false);
          }}
          onClick={(e) => {
            if (e.target instanceof Element && e.target.closest("a")) setMobileMenu(false);
          }}
        >
          <Link to="/" className="block py-1 hover:underline">
            Home
          </Link>
          <Link to="/cart" className="block py-1 hover:underline">
            Winkelmandje ({cartCount})
          </Link>
          <Link to="/wishlist" className="block py-1 hover:underline">
            Verlanglijstje ({wishlistCount})
          </Link>
          <Link to="/account" className="block py-1 hover:underline">
            Account
          </Link>
          <Link to="/seller" className="block py-1 hover:underline">
            Verkopen
          </Link>
        </nav>
      )}

      <CategoryStrip />
    </header>
  );
}

function CategoryStrip() {
  const [cats, setCats] = useState<{ slug: string; name: string }[]>([]);
  useEffect(() => {
    supabase
      .from("categories")
      .select("slug,name")
      .order("sort_order")
      .then(({ data }) => setCats(data ?? []));
  }, []);
  return (
    <div className="bg-brand/90 border-t border-white/10">
      <div className="max-w-7xl mx-auto px-3 py-2 flex gap-4 overflow-x-auto text-sm items-center">
        <Menu className="w-4 h-4 shrink-0" />
        {cats.map((c) => (
          <Link
            key={c.slug}
            to="/c/$slug"
            params={{ slug: c.slug }}
            className="whitespace-nowrap hover:underline"
          >
            {c.name}
          </Link>
        ))}
      </div>
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="bg-brand text-brand-foreground mt-12">
      <div className="max-w-7xl mx-auto px-4 py-8 grid grid-cols-2 md:grid-cols-4 gap-6 text-sm">
        <div>
          <h4 className="font-bold mb-2">Service & contact</h4>
          <ul className="space-y-1 opacity-90">
            <li>Klantenservice</li>
            <li>Retourneren</li>
          </ul>
        </div>
        <div>
          <h4 className="font-bold mb-2">Over BORVAT</h4>
          <ul className="space-y-1 opacity-90">
            <li>Over ons</li>
            <li>Werken bij</li>
            <li>Pers</li>
          </ul>
        </div>
        <div>
          <h4 className="font-bold mb-2">Verkopen</h4>
          <ul className="space-y-1 opacity-90">
            <li>
              <Link to="/seller" className="hover:underline">
                Word verkoper
              </Link>
            </li>
            <li>Verkopers-hulp</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-3 text-center text-xs opacity-80">
        © Borvat® — Smart living, made affordable.
      </div>
    </footer>
  );
}
