// This separate exercise has no live endpoint. A build flag alone cannot
// enable it for a logged-in customer on an actual domain or SDK project.
export function supportEnabled(
  flags: {
    VITE_BORVAT_HELP?: string;
    VITE_SUPABASE_URL?: string;
    VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  },
  origin: string,
) {
  return (
    flags.VITE_BORVAT_HELP === "rehearsal" &&
    flags.VITE_SUPABASE_URL === "https://catalogue.borvat.invalid" &&
    flags.VITE_SUPABASE_PUBLISHABLE_KEY === "local-browser-test-only" &&
    /^http:\/\/127\.0\.0\.1(?::[1-9]\d{0,4})?$/.test(origin)
  );
}
export function localSupport() {
  return (
    typeof window !== "undefined" &&
    supportEnabled(
      {
        VITE_BORVAT_HELP: import.meta.env?.VITE_BORVAT_HELP,
        VITE_SUPABASE_URL: import.meta.env?.VITE_SUPABASE_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
      window.location.origin,
    )
  );
}
