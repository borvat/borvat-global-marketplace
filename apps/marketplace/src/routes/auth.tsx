import { readMarket, storeTarget } from "@/lib/catalog/store-market";
import { useStoreMarket } from "@/hooks/use-store-market";
import { authLabels } from "@/lib/catalog/store-auth";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, MailCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { internalDestination, sessionOwner } from "@/lib/identity-screen";

export const Route = createFileRoute("/auth")({
  validateSearch: (raw: Record<string, unknown>): { next?: string } =>
    raw.next === undefined ? {} : { next: internalDestination(raw.next) },
  head: ({ match }) => {
    const ui = authLabels[readMarket(match.search).language];
    return {
      meta: [
        { title: ui.title },
        { name: "description", content: ui.description },
        { name: "robots", content: "noindex,nofollow" },
        { name: "referrer", content: "no-referrer" },
      ],
    };
  },
  component: AuthPage,
});

function AuthPage() {
  const search = Route.useSearch();
  const destination = internalDestination(search.next);
  return <Credentials key={destination} target={storeTarget(destination, search)} />;
}

const input =
  "mt-1.5 min-h-12 w-full rounded-xl border border-slate-400 bg-background px-3 text-base outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/50";
function Credentials({ target }: { target: string }) {
  const market = useStoreMarket(),
    ui = authLabels[market.language];

  // Don't accept autofill or typing while a server-rendered form is waiting
  // for React to attach its controlled inputs and submit handler.
  const hydrated = useHydrated();
  const [register, signup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, working] = useState(false);
  const [sent, confirm] = useState(false);
  const [error, warn] = useState<"" | "nameError" | "registerError" | "loginError" | "googleError">(
    "",
  );
  const [visible, reveal] = useState(false);
  const lock = useRef(false),
    active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  function choose(next: boolean) {
    if (lock.current) return;
    warn("");
    reveal(false);
    confirm(false);
    setPassword("");
    signup(next);
  }
  function begin() {
    if (lock.current || !active.current) return false;
    lock.current = true;
    working(true);
    warn("");
    return true;
  }
  function finish() {
    lock.current = false;
    if (active.current) working(false);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!begin()) return;
    try {
      const address = email.trim();
      if (register && !name.trim()) {
        warn("nameError");
        return;
      }
      const credentials = { email: address, password };
      const response = register
        ? await supabase.auth.signUp({
            ...credentials,
            options: {
              emailRedirectTo: window.location.origin + target,
              data: { full_name: name.trim() },
            },
          })
        : await supabase.auth.signInWithPassword(credentials);
      if (!active.current) return;
      if (response.error) throw Error("unavailable");
      if (register && !response.data.session) {
        setPassword("");
        reveal(false);
        confirm(true);
        return;
      }
      if (!response.data.session || !response.data.user?.id) throw Error("unavailable");
      await sessionOwner(supabase.auth, response.data.user.id);
      if (active.current) window.location.assign(target);
    } catch {
      if (active.current) warn(register ? "registerError" : "loginError");
    } finally {
      finish();
    }
  }
  async function google() {
    if (!begin()) return;
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: window.location.origin + target,
      });
      if (!active.current) return;
      if (result.error) throw Error("unavailable");
      if (result.redirected) return;
      await sessionOwner(supabase.auth);
      if (active.current) window.location.assign(target);
    } catch {
      if (active.current) warn("googleError");
    } finally {
      finish();
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
        {sent ? (
          <div role="status" className="space-y-4">
            <MailCheck aria-hidden className="size-8 text-brand" />
            <h1 className="text-2xl font-bold">{ui.confirm}</h1>
            <p className="text-sm leading-relaxed">{ui.confirmText}</p>
            <button
              className="min-h-12 w-full rounded-xl bg-brand font-bold text-brand-foreground"
              type="button"
              onClick={() => choose(false)}
            >
              {ui.back}
            </button>
          </div>
        ) : (
          <>
            <h1 className="mb-1 text-2xl font-bold">{register ? ui.create : ui.login}</h1>
            <p className="mb-5 text-sm text-muted-foreground">
              {register ? ui.createIntro : ui.welcome}
            </p>
            <button
              type="button"
              onClick={google}
              disabled={!hydrated || busy}
              className="mb-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-400 text-sm font-semibold hover:bg-muted"
            >
              <svg aria-hidden className="w-4 h-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>{" "}
              {ui.google}
            </button>
            <div className="mb-4 flex items-center justify-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              {ui.or}
              <span className="h-px flex-1 bg-border" />
            </div>
            {error && (
              <p
                role="alert"
                className="mb-4 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900"
              >
                {ui[error]}
              </p>
            )}
            <form onSubmit={submit} aria-busy={!hydrated || busy} className="space-y-4 text-sm">
              {register && (
                <label className="block font-medium">
                  {ui.name}
                  <input
                    autoComplete="name"
                    disabled={!hydrated || busy}
                    required
                    maxLength={150}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={input}
                  />
                </label>
              )}
              <label className="block font-medium">
                {ui.email}
                <input
                  disabled={!hydrated || busy}
                  type="email"
                  dir="ltr"
                  required
                  autoComplete="email"
                  autoCapitalize="none"
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={input}
                />
              </label>
              <div>
                <label className="font-medium" htmlFor="account-password">
                  {ui.password}
                </label>
                <div className="relative">
                  <input
                    id="account-password"
                    required
                    type={visible ? "text" : "password"}
                    autoComplete={register ? "new-password" : "current-password"}
                    minLength={register ? 6 : undefined}
                    disabled={!hydrated || busy}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-describedby={register ? "account-guidance" : undefined}
                    className={input + " pe-12"}
                  />
                  <button
                    type="button"
                    aria-label={visible ? ui.hide : ui.show}
                    disabled={!hydrated || busy}
                    onClick={() => reveal(!visible)}
                    className="absolute bottom-0 end-0 flex size-12 items-center justify-center rounded-xl text-brand"
                  >
                    {visible ? (
                      <EyeOff aria-hidden className="size-5" />
                    ) : (
                      <Eye aria-hidden className="size-5" />
                    )}
                  </button>
                </div>
                {register && (
                  <p id="account-guidance" className="mt-1.5 text-xs text-muted-foreground">
                    {ui.hint}
                  </p>
                )}
              </div>
              <button
                type="submit"
                disabled={!hydrated || busy}
                className="min-h-12 w-full rounded-xl bg-brand font-bold text-brand-foreground hover:opacity-95"
              >
                {!hydrated ? ui.loading : busy ? ui.checking : register ? ui.create : ui.login}
              </button>
            </form>
            <button
              type="button"
              disabled={!hydrated || busy}
              className="mt-3 min-h-11 w-full text-sm font-semibold text-brand underline underline-offset-2"
              onClick={() => choose(!register)}
            >
              {register ? ui.registered : ui.noAccount}
            </button>
          </>
        )}
      </div>
      <Link to="/" className="mt-5 block text-center text-sm text-brand underline">
        {ui.home}
      </Link>
    </div>
  );
}
