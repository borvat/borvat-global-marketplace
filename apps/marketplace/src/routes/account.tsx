import { readMarket, storeMoney } from "@/lib/catalog/store-market";
import { useStoreMarket } from "@/hooks/use-store-market";
import { accountLabels } from "@/lib/catalog/store-account";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { savedCount } from "@/lib/catalog/buyer-lists";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { orderState } from "@/lib/catalog/store-order-status";
import {
  accountName,
  accountOrders,
  buyerOrderStatus,
  type RecentBuyerOrder,
} from "@/lib/buyer-account";
import { toast } from "sonner";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Heart,
  LogOut,
  MessageCircle,
  Package,
  ReceiptText,
  RotateCcw,
  Settings,
  ShieldCheck,
  Store,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export const Route = createFileRoute("/account")({
  ssr: false,
  head: ({ match }) => {
    const ui = accountLabels[readMarket(match.search).language];
    return {
      meta: [
        { title: ui.title },
        { name: "robots", content: "noindex,nofollow" },
        { name: "referrer", content: "no-referrer" },
      ],
    };
  },
  component: Account,
});

type AccountData = {
  uid: string;
  name: string | null;
  email: string | null;
  profileError: boolean;
};
type OrdersState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; orders: RecentBuyerOrder[] };
type Destination = "/account" | "/orders" | "/wishlist" | "/account/support" | "/seller";
const focus =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function Account() {
  const market = useStoreMarket(),
    ui = accountLabels[market.language];

  const identity = useVerifiedBuyer();
  const navigate = useNavigate();
  useEffect(() => {
    if (identity.phase === "signedOut")
      void navigate({ to: "/auth", search: { next: "/account" }, replace: true });
  }, [identity.phase, navigate]);
  if (identity.phase === "unavailable")
    return (
      <div role="alert" className="p-6">
        {ui.verifyFailed}{" "}
        <button className="text-brand underline" onClick={() => window.location.reload()}>
          {ui.retry}
        </button>
      </div>
    );
  if (!identity.id)
    return (
      <div role="status" className="p-6">
        {ui.checking}
      </div>
    );
  return <MyAccount key={identity.id} owner={identity.id} />;
}
function MyAccount({ owner }: { owner: string }) {
  const market = useStoreMarket(),
    ui = accountLabels[market.language];

  const navigate = useNavigate();
  const [account, setAccount] = useState<AccountData | null>(null);
  const [accountError, setAccountError] = useState(false);
  const [orders, setOrders] = useState<OrdersState>({ kind: "loading" });
  const [wishlistCount, setWishlistCount] = useState<number | null>(null);
  const [wishlistLoaded, setWishlistLoaded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setAccountError(false);
    setOrders({ kind: "loading" });
    setWishlistLoaded(false);
    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user.id !== owner) {
        cancelled = true;
        return;
      }
      if (event === "USER_UPDATED") setAttempt((value) => value + 1);
    });
    void (async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (cancelled) return;
        if (error || data.user?.id !== owner) {
          setAccountError(true);
          return;
        }
        const uid = data.user.id;
        setAccount({ uid, name: null, email: data.user.email ?? null, profileError: false });
        // Independent results: an unavailable wishlist must never hide real orders.
        await Promise.allSettled([
          accountName(supabase, uid).then(
            (name) => {
              if (!cancelled)
                setAccount({ uid, name, email: data.user?.email ?? null, profileError: false });
            },
            () => {
              if (!cancelled)
                setAccount({
                  uid,
                  name: null,
                  email: data.user?.email ?? null,
                  profileError: true,
                });
            },
          ),
          accountOrders(supabase, uid).then(
            (orders) => {
              if (!cancelled) setOrders({ kind: "ready", orders });
            },
            () => {
              if (!cancelled) setOrders({ kind: "error" });
            },
          ),
          savedCount(supabase, uid)
            .then(
              (value) => {
                if (!cancelled) setWishlistCount(value);
              },
              () => {
                if (!cancelled) setWishlistCount(null);
              },
            )
            .finally(() => {
              if (!cancelled) setWishlistLoaded(true);
            }),
        ]);
      } catch {
        if (!cancelled) setAccountError(true);
      }
    })();
    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
    };
  }, [owner, attempt]);

  async function signOut() {
    setSigningOut(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      toast.success(ui.signedOut);
      void navigate({ to: "/auth", replace: true });
    } catch {
      toast.error(ui.logoutError);
    } finally {
      setSigningOut(false);
    }
  }

  if (accountError)
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center" role="alert">
        <UserRound className="mx-auto mb-4 size-8 text-muted-foreground" aria-hidden="true" />
        <h1 className="text-2xl font-bold">{ui.unavailable}</h1>
        <p className="mt-3 text-sm text-muted-foreground">{ui.readError}</p>
        <Button className="mt-6" onClick={() => setAttempt((value) => value + 1)}>
          {ui.retry}
        </Button>
      </div>
    );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-10">
      <div className="mb-6 flex items-center gap-2 text-xs text-muted-foreground">
        <Link to="/" className={`rounded-sm hover:text-foreground ${focus}`}>
          {ui.home}
        </Link>
        <ChevronRight className="size-3 rtl:rotate-180" aria-hidden="true" />
        <span>{ui.account}</span>
      </div>
      <div className="grid min-w-0 gap-6 lg:grid-cols-[224px_minmax(0,1fr)] lg:gap-10">
        <aside className="min-w-0" aria-label={ui.menu}>
          <div className="mb-5 hidden lg:block">
            <p className="text-xs font-semibold text-brand">BORVAT</p>
            <h2 className="mt-1 text-xl font-bold">{ui.account}</h2>
          </div>
          <Button
            variant="secondary"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-expanded={menuOpen}
            aria-controls="buyer-account-navigation"
            className="h-12 w-full justify-between lg:hidden"
          >
            <span className="flex items-center gap-2">
              <UserRound aria-hidden="true" />
              {ui.account}
            </span>
            <ChevronDown className={menuOpen ? "rotate-180" : ""} aria-hidden="true" />
          </Button>
          <nav
            id="buyer-account-navigation"
            aria-label={ui.account}
            className={`${menuOpen ? "grid" : "hidden"} mt-3 gap-1 lg:mt-0 lg:grid`}
          >
            <NavEntry icon={UserRound} label={ui.account} to="/account" active />
            <NavEntry icon={Package} label={ui.orders} to="/orders" />
            <NavEntry icon={ReceiptText} label={ui.invoices} />
            <NavEntry icon={RotateCcw} label={ui.returns} />
            <NavEntry icon={MessageCircle} label={ui.purchaseHelp} to="/account/support" />
            <NavEntry icon={Settings} label={ui.settings} />
            <NavEntry icon={Heart} label={ui.wishlist} to="/wishlist" />
            <div className="my-3 border-t border-border" />
            <NavEntry icon={Store} label={ui.sell} to="/seller" />
            <Button
              variant="ghost"
              onClick={signOut}
              disabled={!account || signingOut}
              className="h-11 justify-start px-3 text-muted-foreground hover:bg-muted hover:text-destructive"
            >
              <LogOut aria-hidden="true" />
              {signingOut ? ui.signingOut : ui.logout}
            </Button>
          </nav>
          <div className="mt-8 hidden border-t border-border pt-5 lg:block">
            <div className="flex items-center gap-2 text-xs font-medium">
              <ShieldCheck className="size-4 text-success" aria-hidden="true" />
              {ui.buyer}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{ui.summary}</p>
          </div>
        </aside>

        <div className="min-w-0 space-y-8">
          <section
            aria-labelledby="account-greeting"
            className="bg-gradient-to-br from-account-sky via-account-sky-soft to-background px-5 py-7 sm:px-8 sm:py-8"
          >
            <p className="mb-2 text-xs font-semibold text-account-sky-foreground">{ui.hello}</p>
            <h1
              id="account-greeting"
              className="break-words text-3xl font-bold leading-tight sm:text-4xl"
            >
              {account
                ? account.name
                  ? ui.hi.replace("{name}", () => account.name ?? "")
                  : ui.welcome
                : ui.loadingAccount}
              <span className="text-brand" aria-hidden="true">
                .
              </span>
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{ui.intro}</p>
            <div className="mt-6 grid grid-cols-1 gap-2 min-[480px]:grid-cols-2 sm:gap-3 xl:grid-cols-4">
              <Shortcut icon={Package} label={ui.orders} detail={ui.purchases} to="/orders" />
              <Shortcut
                icon={MessageCircle}
                label={ui.service}
                detail={ui.helpOrder}
                to="/account/support"
              />
              <Shortcut icon={ReceiptText} label={ui.invoices} detail={ui.notYet} />
              <Shortcut icon={RotateCcw} label={ui.returns} detail={ui.notYet} />
            </div>
          </section>

          <section aria-labelledby="latest-orders" aria-busy={orders.kind === "loading"}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <h2 id="latest-orders" className="text-xl font-bold">
                {ui.latest}
              </h2>
              <Button asChild variant="link" className="h-auto px-0 text-xs sm:text-sm">
                <Link to="/orders">
                  {ui.all} <ArrowRight className="rtl:rotate-180" aria-hidden="true" />
                </Link>
              </Button>
            </div>
            {orders.kind === "loading" ? (
              <div role="status" className="space-y-3">
                <span className="sr-only">{ui.loadingOrders}</span>
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-24 animate-pulse rounded-lg bg-muted motion-reduce:animate-none"
                  />
                ))}
              </div>
            ) : orders.kind === "error" ? (
              <div role="alert" className="border-y border-border py-8">
                <p className="font-medium">{ui.ordersFailure}</p>
                <p className="mt-1 text-sm text-muted-foreground">{ui.ordersRetry}</p>
                <Button
                  variant="secondary"
                  className="mt-4"
                  onClick={() => setAttempt((value) => value + 1)}
                >
                  {ui.retry}
                </Button>
              </div>
            ) : orders.orders.length === 0 ? (
              <div className="grid gap-5 border-y border-border py-8 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
                <div className="grid size-14 place-items-center rounded-lg bg-muted">
                  <Package className="size-7 text-muted-foreground" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-semibold">{ui.start}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{ui.empty}</p>
                </div>
                <Button asChild variant="secondary">
                  <Link to="/">
                    {ui.shop} <ArrowRight className="rtl:rotate-180" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            ) : (
              <ul className="divide-y divide-border border-y border-border">
                {orders.orders.map((order) => {
                  const status = buyerOrderStatus(order.status);
                  return (
                    <li key={order.id} className="py-5">
                      <Link
                        to="/orders"
                        search={{ order: order.id }}
                        aria-label={ui.view.replace("{id}", order.id)}
                        className={`grid grid-cols-[48px_minmax(0,1fr)_auto] items-center gap-3 rounded-md sm:gap-5 ${focus}`}
                      >
                        <div className="grid size-12 place-items-center rounded-md bg-muted">
                          <Package className="size-6 text-brand" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold">
                            {ui.number}
                            {market.language === "nl" || market.language === "en" ? "" : " "}
                            <bdi dir="ltr">{order.id.slice(0, 8)}</bdi>
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {new Date(order.created_at).toLocaleDateString(market.locale, {
                              timeZone: "Europe/Amsterdam",
                              day: "numeric",
                              month: "long",
                              year: "numeric",
                            })}
                          </p>
                          <span
                            className={`mt-2 inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium ${status.tone === "success" ? "bg-emerald-50 text-emerald-900" : status.tone === "danger" ? "bg-red-50 text-red-900" : "bg-muted text-foreground"}`}
                          >
                            <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                            {orderState(order.status, market.language)}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-sm font-semibold tabular-nums sm:text-base">
                            {storeMoney(order.total_cents, market)}
                          </span>
                          <ChevronRight
                            className="hidden size-4 text-muted-foreground sm:block rtl:rotate-180"
                            aria-hidden="true"
                          />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <div className="grid min-w-0 gap-5 md:grid-cols-2">
            <section
              aria-labelledby="your-details"
              className="min-w-0 rounded-lg border border-border bg-card p-6"
            >
              <div className="flex items-center gap-3">
                <UserRound className="size-5 text-brand" aria-hidden="true" />
                <h2 id="your-details" className="text-lg font-bold">
                  {ui.details}
                </h2>
              </div>
              <dl className="mt-5 space-y-4 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">{ui.name}</dt>
                  <dd className="mt-1 break-words font-medium">
                    {!account
                      ? ui.loading
                      : account.profileError
                        ? ui.noName
                        : account.name || ui.nameMissing}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">{ui.email}</dt>
                  <dd className="mt-1 break-all font-medium">
                    {account ? account.email || ui.noEmail : ui.loading}
                  </dd>
                </div>
              </dl>
              <div className="mt-6 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
                {ui.editing}
              </div>
            </section>
            <section
              aria-labelledby="your-wishlist"
              className="min-w-0 rounded-lg border border-border bg-card p-6"
            >
              <div className="flex items-center gap-3">
                <Heart className="size-5 text-brand" aria-hidden="true" />
                <h2 id="your-wishlist" className="text-lg font-bold">
                  {ui.wishlist}
                </h2>
              </div>
              <p className="mt-5 text-2xl font-bold">
                {!wishlistLoaded
                  ? ui.loading
                  : wishlistCount === null
                    ? ui.saved
                    : market.language === "ar"
                      ? `${ui.saved} · ${wishlistCount}`
                      : `${wishlistCount} ${wishlistCount === 1 ? ui.one : ui.many}`}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {wishlistLoaded && wishlistCount === null
                  ? ui.countError
                  : wishlistCount === 0
                    ? ui.keep
                    : ui.savedTogether}
              </p>
              <Button asChild variant="link" className="mt-5 h-auto px-0">
                <Link to="/wishlist">
                  {ui.openSaved} <ArrowRight className="rtl:rotate-180" aria-hidden="true" />
                </Link>
              </Button>
            </section>
          </div>

          <section
            aria-labelledby="borvat-support"
            className="grid gap-4 border-t border-border pt-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <MessageCircle className="size-5 text-muted-foreground" aria-hidden="true" />
                <h2 id="borvat-support" className="font-semibold">
                  {ui.support}
                </h2>
              </div>
              <p className="mt-2 max-w-xl text-xs leading-relaxed text-muted-foreground">
                {ui.helpIntro}
              </p>
            </div>
            <Button asChild variant="secondary">
              <Link to="/account/support">
                {ui.help} <ArrowRight className="rtl:rotate-180" aria-hidden="true" />
              </Link>
            </Button>
          </section>
        </div>
      </div>
    </div>
  );
}

function NavEntry({
  icon: Icon,
  label,
  to,
  active,
}: {
  icon: LucideIcon;
  label: string;
  to?: Destination;
  active?: boolean;
}) {
  const market = useStoreMarket(),
    ui = accountLabels[market.language];

  if (!to)
    return (
      <div
        aria-disabled="true"
        className="flex min-h-11 items-center gap-3 px-3 py-2 text-muted-foreground"
      >
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm">{label}</p>
          <p className="text-[10px]">{ui.notYet}</p>
        </div>
      </div>
    );
  return (
    <Button
      asChild
      variant="ghost"
      className={`h-11 w-full justify-start px-3 hover:bg-muted hover:text-foreground ${active ? "bg-card font-semibold text-foreground border-l-2 border-accent" : "text-muted-foreground"}`}
    >
      <Link to={to} aria-current={active ? "page" : undefined}>
        <Icon aria-hidden="true" />
        <span>{label}</span>
      </Link>
    </Button>
  );
}

function Shortcut({
  icon: Icon,
  label,
  detail,
  to,
}: {
  icon: LucideIcon;
  label: string;
  detail: string;
  to?: Destination;
}) {
  const contents = (
    <>
      <Icon
        className={`size-5 shrink-0 ${to ? "text-account-sky-foreground" : "text-muted-foreground"}`}
        aria-hidden
      />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="mt-1 block text-xs font-normal leading-relaxed text-muted-foreground">
          {detail}
        </span>
      </span>
      {to && (
        <ChevronRight
          className="size-4 shrink-0 text-brand rtl:rotate-180 xl:absolute xl:end-4 xl:top-4"
          aria-hidden
        />
      )}
    </>
  );
  const classes =
    "relative flex min-w-0 items-center gap-3 rounded-xl border p-3 text-start xl:flex-col xl:items-start xl:p-4";
  return to ? (
    <Link
      className={`${classes} border-border bg-card hover:border-account-sky-foreground/50 ${focus}`}
      to={to}
    >
      {contents}
    </Link>
  ) : (
    <div className={`${classes} border-transparent bg-background/50 text-muted-foreground`}>
      {contents}
    </div>
  );
}
