import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ShieldAlert } from "lucide-react";

export const Route = createFileRoute("/_authenticated/review")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Seller verification — Borvat" },
      { name: "description", content: "Independent seller verification review workspace." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Seller verification — Borvat" },
      { property: "og:description", content: "Independent verification review workspace." },
    ],
  }),
  component: ReviewLayout,
});

function ReviewLayout() {
  const [state, setState] = useState<"checking" | "ok" | "denied">("checking");
  useEffect(() => {
    let current = true;
    async function check() {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) throw Error("actor");
      const checks = await Promise.all([
        supabase.rpc("has_role", { _user_id: data.user.id, _role: "seller_verification_reviewer" }),
        supabase.rpc("has_role", { _user_id: data.user.id, _role: "admin" }),
      ]);
      if (current) setState(checks.some((r) => !r.error && r.data === true) ? "ok" : "denied");
    }
    void check().catch(() => {
      if (current) setState("denied");
    });
    return () => {
      current = false;
    };
  }, []);
  if (state === "checking") {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 text-muted-foreground">Toegang controleren…</div>
    );
  }
  if (state === "denied") {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded border border-border bg-card p-8">
          <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <div className="mb-1 font-semibold">Geen toegang</div>
          <div className="text-sm text-muted-foreground">
            Alleen bevoegde medewerkers mogen verkopersaanvragen beoordelen.
          </div>
        </div>
      </div>
    );
  }

  return <Outlet />;
}
