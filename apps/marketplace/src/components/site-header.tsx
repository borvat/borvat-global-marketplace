import { useEffect, useState, useRef } from "react";
import { catalogueHeader } from "@/lib/navigation-surfaces";
import { CategoryDirectory } from "./category-directory";
import { useCategories } from "@/hooks/use-public-catalogue";
import { Link, useNavigate, useRouterState, useHydrated } from "@tanstack/react-router";
import { Search, ShoppingCart, User, Menu, Store, Heart, PlayCircle } from "lucide-react";
import { useBuyerBasket } from "@/hooks/use-buyer-basket";
import { cartUnits, savedCount } from "@/lib/catalog/buyer-lists";
import { supabase } from "@/integrations/supabase/client";
import { useVerifiedBuyer, basketChange } from "@/hooks/use-verified-buyer";
import { BorvatMark } from "./commercial/shop/brand";

import { navigation } from "@/lib/catalog/store-navigation";
import { useStoreMarket } from "@/hooks/use-store-market";
import { department } from "@/lib/catalog/store-departments";
import { StoreMarketPicker } from "./store-market-picker";

export function SiteHeader() {
  const ui = navigation[useStoreMarket().language];
  const { id: userId } = useVerifiedBuyer();
  const [counts, setCounts] = useState<{
    owner: string;
    cart: number | null;
    wishlist: number | null;
  } | null>(null);
  const cartPage = useRouterState({
    select: (s) => s.location.pathname === "/cart" || s.location.pathname === "/cart/",
  });
  // A sign-in page is about to leave. Do not fetch any signed-in lists
  // from that document during the credentials-to-destination transition.
  const credentials = useRouterState({
    select: (s) => s.location.pathname === "/auth" || s.location.pathname === "/auth/",
  });
  const { cart: active } = useBuyerBasket(cartPage ? userId : null);
  const cartCount = !userId
    ? 0
    : cartPage
      ? (active?.summary.count ?? null)
      : counts?.owner === userId
        ? counts.cart
        : null;
  const wishlistCount = counts && counts.owner === userId ? counts.wishlist : null;
  const follows = useRouterState({ select: (s) => catalogueHeader(s.location.pathname) });
  const term = useRouterState({
    select: (s) =>
      s.location.pathname === "/search" && typeof s.location.search.q === "string"
        ? s.location.search.q
        : "",
  });
  const interactive = useHydrated();
  const menuButton = useRef<HTMLButtonElement>(null);
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    setCounts(null);
    if (!userId || credentials) return;
    let revision = 0;
    function load() {
      if (!userId) return;
      const current = ++revision;
      setCounts(null);
      void Promise.allSettled([
        cartPage ? null : cartUnits(supabase, userId),
        savedCount(supabase, userId),
      ]).then(([cart, wishlist]) => {
        if (current !== revision) return;
        setCounts({
          owner: userId,
          cart: cart.status === "fulfilled" ? cart.value : null,
          wishlist: wishlist.status === "fulfilled" ? wishlist.value : null,
        });
      });
    }
    load();
    window.addEventListener(basketChange, load);
    return () => {
      ++revision;
      window.removeEventListener(basketChange, load);
    };
  }, [userId, cartPage, credentials]);

  return (
    <header
      className={`bg-brand text-brand-foreground z-40 ${follows === "all" ? "sticky top-0" : follows === "desktop" ? "relative md:sticky md:top-0" : "relative"}`}
      onKeyDown={(e) => {
        if (e.key === "Escape" && mobileMenu) {
          setMobileMenu(false);
          menuButton.current?.focus();
        }
      }}
    >
      <div className="max-w-7xl mx-auto px-2 py-2 flex items-center gap-1.5 sm:px-3 sm:gap-3">
        <Link
          to="/"
          className="flex shrink-0 items-center rounded-lg bg-white px-1.5 py-2 text-brand [--bv-spark:#d83935] min-[350px]:px-2 min-[350px]:py-1.5 [&_svg]:h-auto [&_svg]:w-[3.375rem] min-[350px]:[&_svg]:w-[4.25rem] sm:[&_svg]:w-28"
          aria-label={ui.homeLink}
        >
          <BorvatMark />
        </Link>

        <HeaderSearch key={term} term={term} />

        <nav aria-label={ui.my} className="hidden lg:flex items-center gap-4 text-sm">
          {userId ? (
            <>
              <Link to="/account" className="flex items-center gap-1 hover:underline">
                <User className="w-4 h-4" /> {ui.account}
              </Link>
              <Link to="/wishlist" className="flex items-center gap-1 hover:underline relative">
                <Heart className="w-4 h-4" /> {ui.wish}
                {wishlistCount !== null && wishlistCount > 0 && (
                  <span className="absolute -top-2 -right-2 bg-accent-yellow text-accent-foreground text-xs rounded-full min-w-4 px-1 h-4 flex items-center justify-center font-bold">
                    {wishlistCount}
                  </span>
                )}
              </Link>
            </>
          ) : (
            <Link to="/auth" className="flex items-center gap-1 hover:underline">
              <User className="w-4 h-4" /> {ui.enter}
            </Link>
          )}
          <Link to="/seller" className="flex items-center gap-1 hover:underline">
            <Store className="w-4 h-4" /> {ui.sell}
          </Link>
        </nav>
        <Link
          to="/cart"
          className="relative flex size-10 shrink-0 items-center justify-center rounded-xl hover:bg-white/10"
          onClick={() => setMobileMenu(false)}
          aria-label={cartCount === null ? ui.basket : `${ui.basket} (${cartCount})`}
        >
          <ShoppingCart aria-hidden className="size-5" />
          {cartCount !== null && cartCount > 0 && (
            <span
              aria-hidden
              className="absolute -end-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent-yellow px-1 text-xs font-bold text-accent-foreground"
            >
              {cartCount > 99 ? "99+" : cartCount}
            </span>
          )}
        </Link>
        <button
          ref={menuButton}
          disabled={!interactive}
          className="flex size-10 shrink-0 items-center justify-center rounded-xl hover:bg-white/10 lg:hidden"
          onClick={() => setMobileMenu(!mobileMenu)}
          aria-label={ui.menu}
          aria-expanded={mobileMenu}
          aria-controls={mobileMenu ? "borvat-mobile-menu" : undefined}
        >
          <Menu className="w-6 h-6" />
        </button>
      </div>

      {mobileMenu && (
        <nav
          aria-label={ui.my}
          id="borvat-mobile-menu"
          className="lg:hidden border-t border-white/10 bg-brand/95 px-3 py-2 space-y-2 text-sm"
          onClick={(e) => {
            if (e.target instanceof Element && e.target.closest("a")) setMobileMenu(false);
          }}
        >
          <Link to="/" className="block py-1 hover:underline">
            {ui.home}
          </Link>
          {userId ? (
            <>
              <Link to="/wishlist" className="block py-1 hover:underline">
                {ui.wish}
                {wishlistCount === null ? "" : ` (${wishlistCount})`}
              </Link>
              <Link to="/account" className="block py-1 hover:underline">
                {ui.account}
              </Link>
            </>
          ) : (
            <Link to="/auth" className="block py-1 hover:underline">
              {ui.enter}
            </Link>
          )}
          <Link to="/seller" className="block py-1 hover:underline">
            {ui.sell}
          </Link>
        </nav>
      )}

      <CategoryStrip />
    </header>
  );
}

function HeaderSearch({ term }: { term: string }) {
  const ui = navigation[useStoreMarket().language];
  const interactive = useHydrated();
  const [q, setQ] = useState(term);
  const navigate = useNavigate();
  return (
    <form
      role="search"
      aria-label={ui.searchIn}
      onSubmit={(e) => {
        e.preventDefault();
        const clean = q.trim();
        void navigate({ to: "/search", search: clean ? { q: clean } : {} });
      }}
      className="flex min-w-0 flex-1 rounded-xl bg-white shadow-sm focus-within:ring-2 focus-within:ring-white"
    >
      <input
        type="search"
        disabled={!interactive}
        value={q}
        maxLength={100}
        onChange={(e) => setQ(e.target.value)}
        aria-label={ui.searchProduct}
        placeholder={ui.search}
        className="min-w-0 flex-1 text-ellipsis rounded-s-xl px-1.5 py-2 text-sm text-slate-950 outline-none placeholder:text-ellipsis focus:text-clip sm:px-3"
      />
      <button
        type="submit"
        disabled={!interactive}
        className="flex size-11 shrink-0 items-center justify-center rounded-e-xl bg-accent-yellow font-bold text-slate-950"
        aria-label={ui.search}
      >
        <Search aria-hidden className="size-5" />
      </button>
    </form>
  );
}

function CategoryStrip() {
  const market = useStoreMarket(),
    ui = navigation[market.language];
  const catalog = useCategories();
  const cats = catalog.isSuccess ? catalog.data : [];
  return (
    <div className="bg-brand/90 border-t border-white/10">
      <div className="mx-auto flex max-w-7xl items-center gap-1 px-1 sm:px-2">
        <nav
          aria-label={ui.catalog}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 text-[13px] min-[375px]:gap-x-4 min-[375px]:text-sm [&_a]:min-h-11 [&_a]:items-center"
        >
          <CategoryDirectory catalog={catalog} />
          <Link
            to="/reels"
            className="inline-flex items-center gap-1.5 whitespace-nowrap font-semibold hover:underline"
          >
            <PlayCircle aria-hidden className="size-4 shrink-0" /> Reels
          </Link>
          <Link
            to="/search"
            className="inline-flex whitespace-nowrap font-semibold hover:underline"
          >
            {ui.all}
          </Link>
          {cats
            .filter((c) => department(market, c).length <= 14)
            .slice(0, 5)
            .map((c, i) => (
              <Link
                key={c.slug}
                to="/c/$slug"
                params={{ slug: c.slug }}
                className={`hidden whitespace-nowrap hover:underline ${i < 3 ? "lg:inline-flex" : "xl:inline-flex"}`}
              >
                {department(market, c)}
              </Link>
            ))}
        </nav>
        <StoreMarketPicker />
      </div>
    </div>
  );
}

export function SiteFooter() {
  const ui = navigation[useStoreMarket().language];
  return (
    <footer className="bg-brand text-brand-foreground mt-12">
      <nav
        aria-label={ui.quick}
        className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-4 [overflow-wrap:anywhere] py-8 text-sm sm:grid-cols-3"
      >
        <div>
          <h2 className="mb-2 font-bold">{ui.explore}</h2>
          <ul className="space-y-3">
            <li>
              <Link to="/" className="hover:underline">
                {ui.home}
              </Link>
            </li>
            <li>
              <Link to="/reels" className="hover:underline">
                {ui.videos}
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <h2 className="mb-2 font-bold">{ui.my}</h2>
          <ul className="space-y-3">
            <li>
              <Link to="/account" className="hover:underline">
                {ui.account}
              </Link>
            </li>
            <li>
              <Link to="/orders" className="hover:underline">
                {ui.order}
              </Link>
            </li>
            <li>
              <Link to="/wishlist" className="hover:underline">
                {ui.wish}
              </Link>
            </li>
            <li>
              <Link to="/account/support" className="hover:underline">
                {ui.help}
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <h2 className="mb-2 font-bold">{ui.sell}</h2>
          <Link to="/seller" className="hover:underline">
            {ui.seller}
          </Link>
        </div>
      </nav>
      <div className="border-t border-white/10 py-3 text-center text-xs opacity-80">© BORVAT</div>
    </footer>
  );
}
