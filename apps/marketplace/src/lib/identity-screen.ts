import type { OAuthAuthorizationDetails, SupabaseClient } from "@supabase/supabase-js";
import { filled } from "./catalog/evidence";

type Auth = Pick<SupabaseClient["auth"], "getUser" | "oauth">;
const refuse = () => {
  throw Error("identity_not_confirmed");
};
const safeText = (s: string) => !/[\p{Cc}\p{Cf}\\]/u.test(s);

/** A return from local sign-in is always a root-relative path. In particular
 * the OAuth client's eventual callback is never accepted as a login target. */
export function internalDestination(raw: unknown) {
  if (
    !filled(raw) ||
    raw.length > 2048 ||
    !safeText(raw) ||
    !raw.startsWith("/") ||
    raw.startsWith("//")
  )
    return "/";
  try {
    const path = raw.split(/[?#]/, 1)[0];
    const url = new URL(raw, "https://store.invalid");
    if (
      url.origin !== "https://store.invalid" ||
      url.pathname !== path ||
      /^\/auth\/?$/i.test(path) ||
      /%(?:2f|5c|25)/i.test(path) ||
      !safeText(decodeURIComponent(raw))
    )
      return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}
export function validateAuthorizationId(value: unknown) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,256}$/u.test(value)) return refuse();
  return value;
}
function callback(raw: unknown) {
  if (!filled(raw) || !safeText(raw) || raw.trim() !== raw || raw.length > 8192) return refuse();
  const url = new URL(raw);
  if (
    url.username ||
    url.password ||
    url.hash ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" && ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname))
    )
  )
    return refuse();
  return url;
}

/** The OAuth server, never a UI input, supplies the return URL. When a
 * prompt was displayed, check its exact destination and fixed query fields. */
export function consentDestination(raw: unknown, expected?: string) {
  const next = callback(raw);
  if (expected !== undefined) {
    const registered = callback(expected);
    if (next.origin !== registered.origin || next.pathname !== registered.pathname) return refuse();
    for (const name of registered.searchParams.keys()) {
      if (
        JSON.stringify(next.searchParams.getAll(name)) !==
        JSON.stringify(registered.searchParams.getAll(name))
      )
        return refuse();
    }
  }
  const outcomes = [...next.searchParams.getAll("code"), ...next.searchParams.getAll("error")];
  if (outcomes.length !== 1 || !filled(outcomes[0]) || next.searchParams.getAll("state").length > 1)
    return refuse();
  return next.href;
}
export async function sessionOwner(auth: Pick<Auth, "getUser">, expected?: string) {
  const { data, error } = await auth.getUser();
  if (error || !filled(data?.user?.id) || (expected !== undefined && data.user.id !== expected))
    return refuse();
  return data.user.id;
}

/** Reduce the provider's details to the minimum needed in this screen.
 * In particular do not put email, logo URIs or a session into router data. */
export function consentDetails(raw: OAuthAuthorizationDetails, id: string, owner: string) {
  if (
    !filled(owner) ||
    raw?.authorization_id !== validateAuthorizationId(id) ||
    raw.user?.id !== owner ||
    !filled(raw.client?.id) ||
    !filled(raw.client?.name) ||
    !safeText(raw.client.name) ||
    raw.client.name.length > 180 ||
    !filled(raw.scope) ||
    raw.scope.length > 4096 ||
    !safeText(raw.scope)
  )
    return refuse();
  const scopes = [...new Set(raw.scope.trim().split(/ +/))];
  if (scopes.some((s) => !/^[\x21\x23-\x5b\x5d-\x7e]+$/u.test(s))) return refuse();
  const redirect = callback(raw.redirect_uri);
  return {
    account: owner,
    request: id,
    clientId: raw.client.id,
    client: raw.client.name.trim(),
    scopes,
    redirect: redirect.href,
  };
}
export type ConsentView = ReturnType<typeof consentDetails>;

export async function authorizeStep(auth: Auth, panel: ConsentView, allow: boolean) {
  const owner = await sessionOwner(auth, panel.account);
  const id = validateAuthorizationId(panel.request);
  const current = await auth.oauth.getAuthorizationDetails(id);
  if (current.error || !current.data || !("authorization_id" in current.data)) return refuse();
  const fresh = consentDetails(current.data, id, owner);
  if (
    fresh.clientId !== panel.clientId ||
    fresh.client !== panel.client ||
    fresh.redirect !== panel.redirect ||
    JSON.stringify(fresh.scopes) !== JSON.stringify(panel.scopes)
  )
    return refuse();
  // Supabase otherwise navigates before the client can verify the response.
  await sessionOwner(auth, owner);
  const options = { skipBrowserRedirect: true };
  const result = allow
    ? await auth.oauth.approveAuthorization(id, options)
    : await auth.oauth.denyAuthorization(id, options);
  if (result.error || !result.data) return refuse();
  await sessionOwner(auth, owner);
  return consentDestination(result.data.redirect_url, panel.redirect);
}
