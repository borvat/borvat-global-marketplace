import { missingSeedPhoto } from "./seed-media";

/** The product form uses the project's own product-images storage.
 * Display only local catalogue resources or that project's approved paths.
 * Do not turn every additional gallery entry into a third-party request. */
export function cataloguePhoto(
  raw: unknown,
  projectUrl: string | undefined = import.meta.env?.VITE_SUPABASE_URL,
): string | null {
  if (
    typeof raw !== "string" ||
    !raw ||
    raw !== raw.trim() ||
    raw.length > 4096 ||
    raw.includes("\\") ||
    /\p{Cc}/u.test(raw)
  )
    return null;
  const local = raw.startsWith("/") && !raw.startsWith("//");
  if (!local && !raw.startsWith("https://")) return null;
  try {
    const url = new URL(raw, "https://catalogue.invalid");
    if (url.username || url.password || url.hash) return null;
    if (local) {
      if (
        url.search ||
        missingSeedPhoto(url.pathname) ||
        !/^\/(?:demo|assets|images\/products)\/(?:[\w.-]+\/)*[\w.-]+\.(?:avif|jpe?g|png|webp)$/iu.test(
          url.pathname,
        )
      )
        return null;
      return url.pathname === raw ? raw : null;
    }
    if (!projectUrl || url.origin !== new URL(projectUrl).origin || url.protocol !== "https:")
      return null;
    if (
      !/^\/storage\/v1\/object\/(?:sign|public)\/product-images\/[\w-]+\/[\w.-]+\.(?:avif|jpe?g|png|webp)$/iu.test(
        url.pathname,
      )
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

export function cataloguePhotos(primary: unknown, gallery: unknown): string[] {
  const sources = new Set<string>();
  const add = (raw: unknown) => {
    const source = cataloguePhoto(raw);
    if (source) sources.add(source);
  };
  add(primary);
  if (Array.isArray(gallery))
    for (const raw of gallery) {
      add(raw);
      if (sources.size >= 12) break;
    }
  return [...sources];
}
