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
        search: { next: location.href },
      });
    }
    return { user: data.user };
  },
  component: VerifiedOutlet,
});

function VerifiedOutlet() {
  const { user } = Route.useRouteContext();
  const actor = useVerifiedBuyer();
  if (actor.phase === "loading")
    return (
      <div className="p-6" role="status">
        Account controleren…
      </div>
    );
  if (actor.id !== user.id) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <h1 className="mb-4 text-xl font-bold">Je account is gewijzigd</h1>
        {actor.id ? (
          <Link className="text-brand underline" to="/account">
            Naar mijn account
          </Link>
        ) : (
          <Link className="text-brand underline" to="/auth">
            Inloggen
          </Link>
        )}
      </div>
    );
  }
  // An auth change must also discard state held by a child that reads its
  // initial identity only once, e.g. an editor or an order history.
  return <Outlet key={user.id} />;
}
