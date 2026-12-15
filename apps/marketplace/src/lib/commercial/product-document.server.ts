import { createCommercialDemoAdapter } from "./demo-adapter";
import { anonymousCatalog } from "./public-assistant-catalog";
import { firstOffer } from "./product-document";

// The Team Lab proxy owns the order store. Its Nitro child may read the public
// grouped catalogue only. Never open a second store or derive a URL from Host.
export async function readDocumentOffer(href: string) {
  if (
    process.env.BORVAT_DOCUMENT_SOURCE !== "team-lab" ||
    process.env.NITRO_HOST !== "127.0.0.1" ||
    process.env.NITRO_PORT !== "4176"
  )
    return null;
  const reference = createCommercialDemoAdapter().getServerSnapshot();
  return firstOffer(href, reference, () =>
    anonymousCatalog(AbortSignal.timeout(1900), "http://127.0.0.1:4175"),
  );
}
