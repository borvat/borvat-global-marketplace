// Separate from support and from the normal store facts read. The account
// role review can run only in the synthetic catalogue on local loopback.
export function dispatchEnabled(
  flags: {
    VITE_BORVAT_DISPATCH?: string;
    VITE_SUPABASE_URL?: string;
    VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  },
  origin: string,
) {
  return (
    flags.VITE_BORVAT_DISPATCH === "rehearsal" &&
    flags.VITE_SUPABASE_URL === "https://catalogue.borvat.invalid" &&
    flags.VITE_SUPABASE_PUBLISHABLE_KEY === "local-browser-test-only" &&
    /^http:\/\/127\.0\.0\.1(?::[1-9]\d{0,4})?$/.test(origin)
  );
}
export function localDispatch() {
  return (
    typeof window !== "undefined" &&
    dispatchEnabled(
      {
        VITE_BORVAT_DISPATCH: import.meta.env?.VITE_BORVAT_DISPATCH,
        VITE_SUPABASE_URL: import.meta.env?.VITE_SUPABASE_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
      window.location.origin,
    )
  );
}
