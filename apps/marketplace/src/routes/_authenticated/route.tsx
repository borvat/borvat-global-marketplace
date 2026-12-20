import { marketQuery, isShoppingPath } from "@/lib/catalog/store-market";
import { useStoreMarket } from "@/hooks/use-store-market";
import { authLabels } from "@/lib/catalog/store-auth";
import { createFileRoute, Link, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      throw redirect({
        to: "/auth",
        search: {
          next: location.href,
          ...(isShoppingPath(location.pathname) ? marketQuery(location.search) : {}),
        },
      });
    }
    return { user: data.user };
  },
  component: VerifiedOutlet,
});

function VerifiedOutlet() {
  const market = useStoreMarket(),
    ui = authLabels[market.language];

  const { user } = Route.useRouteContext();
  const actor = useVerifiedBuyer();
  if (actor.phase === "loading")
    return (
      <div className="p-6" role="status">
        {ui.verifying}
      </div>
    );
  if (actor.id !== user.id) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <h1 className="mb-4 text-xl font-bold">{ui.changed}</h1>
        {actor.id ? (
          <Link className="text-brand underline" to="/account">
            {ui.account}
          </Link>
        ) : (
          <Link className="text-brand underline" to="/auth">
            {ui.login}
          </Link>
        )}
      </div>
    );
  }
  // An auth change must also discard state held by a child that reads its
  // initial identity only once, e.g. an editor or an order history.
  return <Outlet key={user.id} />;
}
