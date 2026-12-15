// Browser and local MCP use the same anonymous, bounded read. No buyer
// cookie, search string, referrer, private endpoint or stale fallback.
import { readGroupedCatalog, type GroupedCatalog } from "./grouped-catalog";
export async function anonymousCatalog(signal: AbortSignal, origin: "" | "http://127.0.0.1:4175") {
  const res = await fetch(origin + "/api/commerce/catalog?view=grouped", {
    method: "GET",
    redirect: "error",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    headers: { accept: "application/json" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]),
  });
  const reader = res.body?.getReader();
  if (
    !reader ||
    res.status !== 200 ||
    !/^application\/json(?:\s*;|$)/i.test(res.headers.get("content-type") ?? "")
  ) {
    if (reader) await reader.cancel();
    throw Error("CATALOGUE_UNAVAILABLE");
  }
  const chunks: string[] = [];
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 1_048_576) {
      await reader.cancel();
      throw Error("CATALOGUE_UNAVAILABLE");
    }
    chunks.push(decoder.decode(value, { stream: true }));
  }
  const data = JSON.parse(chunks.join("") + decoder.decode()) as GroupedCatalog;
  if (!data.offers.every((o) => Array.isArray(o.countries) && o.countries.length > 0))
    throw Error("CATALOGUE_UNAVAILABLE");
  return readGroupedCatalog(data);
}
