/** Share only simultaneous public catalogue reads in one handler.
 * There is no timer, stale response cache, session or checkout data in the shared promise.
 */
import { gzipSync } from "node:zlib";
import { CommerceError } from "./commerce-errors.mjs";
import { visibleRates } from "./delivery-review.mjs";
import { publishedReviews } from "./product-reviews.mjs";

// The same publication rules protect both shopping and help before checkout.
export const publicOffers = `FROM offers o JOIN sellers s ON s.id=o.seller
        JOIN product_sheets p ON p.product=o.product
        LEFT JOIN product_recalls r ON r.product=o.product
        WHERE o.state='published' AND s.state='approved' AND p.issue IS NULL AND p.public_info IS NOT NULL AND r.product IS NULL`;

const workers = 8;
async function readAvailability(store) {
  const queue = store.catalogCompanies();
  const result = new Map();
  let next = 0;
  let error;
  async function worker() {
    while (!error && next < queue.length) {
      const company = queue[next++];
      try {
        const receiver = store.receivers[company];
        if (!receiver) throw new CommerceError("WMS_NOT_CONNECTED", 503);
        const stock = await receiver.availability();
        if (!stock || typeof stock !== "object")
          throw new CommerceError("WMS_NOT_CONNECTED", 503);
        result.set(company, stock);
      } catch (cause) {
        // Drain the already-started reads before allowing another group to retry.
        error ??=
          cause instanceof CommerceError
            ? cause
            : new CommerceError("SERVICE_UNAVAILABLE", 503);
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(workers, queue.length) }, worker),
  );
  if (error) throw error;
  return result;
}

function grouped(offers) {
  const products = new Map(),
    skus = new Map(),
    sellers = new Map();
  const listings = offers.map((o) => {
    if (!products.has(o.product))
      products.set(o.product, {
        id: o.product,
        title: o.info.title,
        category: o.info.category,
        productInfo: o.productInfo,
      });
    if (!skus.has(o.sku))
      skus.set(o.sku, {
        id: o.sku,
        product: o.product,
        variant: o.info.variant,
        pack: o.pack,
      });
    if (!sellers.has(o.seller))
      sellers.set(o.seller, { id: o.seller, name: o.seller_name });
    return {
      id: o.id,
      sku: o.sku,
      seller: o.seller,
      price: o.price,
      available: o.available,
      countries: o.info.countries,
    };
  });
  return {
    format: "grouped-v1",
    products: [...products.values()],
    skus: [...skus.values()],
    sellers: [...sellers.values()],
    offers: listings,
  };
}

async function currentCatalog(store, collections) {
  const inventory = await readAvailability(store);
  // Re-read the public offers *after* waiting on the warehouse. A recall, edit or
  // suspension may have removed one. Never guess stock for a newly approved company.
  const offers = store.catalog().filter((o) => inventory.has(o.company));
  for (const offer of offers) {
    const units = inventory.get(offer.company)[offer.sku];
    offer.available =
      Number.isSafeInteger(units) && units > 0
        ? Math.floor(units / offer.pack)
        : 0;
  }
  const header = {
    checkoutPolicy: store.checkoutPolicy,
    deliveryRates: visibleRates(store, offers),
    collections,
    reviews: publishedReviews(store.db, offers),
  };
  const formats = new Map();
  return (useGrouped, acceptGzip) => {
    if (!formats.has(useGrouped)) {
      const body = Buffer.from(
        JSON.stringify({
          ...header,
          ...(useGrouped ? grouped(offers) : { offers }),
        }),
      );
      formats.set(useGrouped, { body });
    }
    const format = formats.get(useGrouped);
    if (acceptGzip && format.body.length > 1024) {
      format.gzip ??= gzipSync(format.body, { level: 3 });
      return { bytes: format.gzip, compressed: true };
    }
    return { bytes: format.body, compressed: false };
  };
}

export function publicCatalog(store, collections) {
  let pending;
  return async (useGrouped, acceptGzip) => {
    pending ??= currentCatalog(store, collections).finally(() => {
      pending = undefined;
    });
    const serialize = await pending;
    return serialize(useGrouped, acceptGzip);
  };
}
