// Trust only a literal HTTPS project origin from the same build configuration
// as the browser SDK. Do not derive policy from a request, redirect, tenant,
// database value or storage URL. A malformed setting keeps the local policy.
function project(raw: string | undefined) {
  if (
    !raw ||
    raw.length > 262 ||
    raw !== raw.trim() ||
    !/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\/?$/.test(raw)
  )
    return;
  try {
    const url = new URL(raw);
    if (raw === url.origin || raw === url.origin + "/") return url.origin;
  } catch {
    return;
  }
}
export function contentPolicy(isolated: boolean, configured: string | undefined) {
  const base = isolated ? undefined : project(configured);
  const clip = base ? base + "/storage/v1/object/sign/borvat-reels-private/" : "";
  const images = base
    ? [
        base + "/storage/v1/object/public/product-images/",
        base + "/storage/v1/object/sign/product-images/",
        clip,
      ]
    : [];
  const api = base ? [base + "/auth/v1/", base + "/rest/v1/", base + "/storage/v1/"] : [];
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    ["img-src 'self' data: blob:", ...images].join(" "),
    "font-src 'self' data:",
    ["connect-src 'self'", ...api].join(" "),
    clip ? "media-src 'self' " + clip : "media-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}
