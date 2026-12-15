import { installReturnScans } from "../../../packages/commerce-server/test-return-scans.mjs";
import { installInvoiceRoutes } from "../../../packages/commerce-server/test-invoicing.mjs";
/** Local review fixture only. No injected users, bindings, API origins, DB URLs or provider. */
import { createHash, createHmac, randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { CommerceStore } from "../../../packages/commerce-server/store.mjs";
import {
  installMatchBook,
  labCatalogReview,
} from "../../../packages/commerce-server/catalog-match.mjs";
import { merchantCatalog } from "./merchants.mjs";
import { stockCards } from "./stock-cards.mjs";
import { demoProduct } from "../../../packages/markets/demo-product.mjs";
import { simulatedBank } from "./bank.mjs";
import { simulatedWarehouse } from "./warehouse.mjs";

// Explicit local-only restart fixture. It never adopts a pre-existing store or
// starts an HTTP listener. An incomplete seed is not safe to resume.
const fixtureFiles = [
  "orders.sqlite",
  "simulated-provider.sqlite",
  "simulated-warehouse.sqlite",
];
function openFixture(catalog, persistent) {
  const { dir, fixtureKey } = persistent;
  if (
    !isAbsolute(dir ?? "") ||
    resolve(dir) !== dir ||
    !/^[a-f0-9]{64}$/.test(fixtureKey ?? "") ||
    realpathSync(dir) !== dir
  )
    throw Error("Invalid private synthetic fixture");
  const directory = lstatSync(dir);
  if (!directory.isDirectory() || directory.mode & 0o077)
    throw Error("Invalid private synthetic fixture directory");
  const marker = join(dir, ".borvat-synthetic-only");
  const ready = join(dir, ".borvat-reopen-v1");
  const profile = JSON.stringify({
    catalog: createHash("sha256").update(JSON.stringify(catalog)).digest("hex"),
    proof: createHmac("sha256", fixtureKey)
      .update("borvat fixture marker v1")
      .digest("hex"),
  });
  const entries = readdirSync(dir, { withFileTypes: true });
  const reopening = entries.length > 0;
  if (reopening) {
    const allowed = new Set([
      ".borvat-synthetic-only",
      ".borvat-reopen-v1",
      ...fixtureFiles.flatMap((f) => [f, f + "-wal", f + "-shm"]),
    ]);
    if (
      entries.some((f) => !f.isFile() || !allowed.has(f.name)) ||
      ![marker, ready, ...fixtureFiles.map((f) => join(dir, f))].every(
        existsSync,
      ) ||
      readFileSync(ready, "utf8") !== profile
    )
      throw Error("Synthetic fixture identity or seed did not match");
  } else {
    writeFileSync(marker, "", { flag: "wx", mode: 0o600 });
  }
  return {
    dir,
    reopening,
    password: (actor) =>
      createHmac("sha256", fixtureKey)
        .update("borvat fixture login v1:" + actor)
        .digest("hex"),
    finish: () => {
      if (reopening) return;
      const temp = ready + ".pending";
      writeFileSync(temp, profile, { flag: "wx", mode: 0o600 });
      renameSync(temp, ready);
    },
  };
}

export function setupLab(
  catalog,
  {
    inviteThird = false,
    dayCheck = false,
    catalogCheck = false,
    shortfallCheck = false,
    merchantCheck = false,
    persistent = null,
  } = {},
) {
  if (
    [dayCheck, catalogCheck, shortfallCheck, merchantCheck].filter(Boolean)
      .length > 1
  )
    throw Error("Choose one lab exercise.");
  if (
    catalog.mode !== "synthetic-memory-only" ||
    catalog.version !== "borvat.catalog.v1" ||
    catalog.skus.some((s) => s.references.length) ||
    catalog.products.some((p) => p.media.length)
  )
    throw Error(
      "The lab requires synthetic fixtures without external identifiers or media",
    );
  if (
    persistent &&
    (inviteThird || dayCheck || catalogCheck || shortfallCheck || merchantCheck)
  )
    throw Error(
      "The restart fixture only supports the basic synthetic catalogue",
    );
  const fixture = persistent ? openFixture(catalog, persistent) : null;
  const dir =
    fixture?.dir ??
    realpathSync(mkdtempSync(join(tmpdir(), "borvat-test-session-")));
  let bank,
    warehouse,
    store,
    closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    try {
      store?.close();
    } finally {
      try {
        try {
          warehouse?.close();
        } finally {
          bank?.close();
        }
      } finally {
        if (!fixture) rmSync(dir, { recursive: true, force: true });
      }
    }
  };
  try {
    if (!fixture) writeFileSync(join(dir, ".borvat-synthetic-only"), "");
    if (merchantCheck) catalog = merchantCatalog(catalog);
    const sellers = catalog.stores.map((s) => ({
      id: s.id,
      company: s.companyId,
      name: s.name,
    }));
    const invited = merchantCheck
      ? {
          id: "demo-g",
          company: "company-demo-g",
          name: "Studio G",
          invitation: true,
        }
      : {
          id: "demo-c",
          company: "company-demo-c",
          name: "Voorbeeldwinkel C",
          invitation: true,
        };
    if (inviteThird || merchantCheck) sellers.push(invited);
    const users = [
      { id: "admin", role: "admin" },
      { id: "appeals", role: "admin" },
      ...sellers.map((s) => ({ id: s.id, role: "seller", seller: s.id })),
    ].map((u) => ({
      ...u,
      email: u.id + "@example.test",
      password: fixture ? fixture.password(u.id) : randomUUID(),
    }));
    const stock = [];
    const offers = catalog.offers.map((o) => {
      const sku = catalog.skus.find((s) => s.id === o.skuId);
      const p = catalog.products.find((p) => p.id === sku.productId);
      const seller = sellers.find((s) => s.id === o.storeId);
      stock.push({
        company: seller.company,
        sku: sku.id,
        pack: sku.packQuantity,
        units: o.availabilityExample * sku.packQuantity,
      });
      return {
        id: o.id,
        product: p.id,
        sku: sku.id,
        seller: seller.id,
        pack: sku.packQuantity,
        price: o.priceCents,
        info: {
          title: p.title,
          category: p.category,
          variant: sku.variant,
          countries: o.countries,
        },
      };
    });
    if (inviteThird || merchantCheck) {
      // A distinct company may list the existing master SKU. Its stock is never
      // copied from another shop. The new sale offer starts as an unpublished draft.
      const sample = offers.find(
        (o) => o.product === "prd_015" && o.pack === 1,
      );
      if (!sample) throw Error("Missing headphones rehearsal product");
      stock.push({
        company: invited.company,
        sku: sample.sku,
        pack: 1,
        units: 3,
      });
      offers.push({
        ...sample,
        id: "demo-offer-headphones-" + invited.id.slice(5),
        seller: invited.id,
        price: 6850,
      });
    }
    const book =
      catalogCheck || merchantCheck ? stockCards(merchantCheck) : null;
    if (book) stock.push(...book.stock);
    warehouse = simulatedWarehouse(dir, stock, () => store.now());
    bank = simulatedBank(
      dir,
      dayCheck
        ? { statementClock: () => store.now() }
        : shortfallCheck
          ? { shortfallClock: () => store.now() }
          : {},
    );
    store = new CommerceStore({
      path: join(dir, "orders.sqlite"),
      receivers: warehouse.receivers,
      checkoutPolicy: fixture ? "combined" : "separate",
      testMailbox: {
        capture: "local-only",
        label: (value, language) =>
          Object.hasOwn(catalog.receiptLabels ?? {}, value)
            ? (catalog.receiptLabels[value][language] ?? value)
            : value,
      },
      // Illustration for this disposable exercise only. No configured marketplace rate.
      testFees: new Map(
        sellers.map((s) => [
          s.id,
          {
            version: "LAB-EUR-01",
            company: s.company,
            itemsBps:
              merchantCheck &&
              catalog.stores.find((row) => row.id === s.id)?.commissionFree ===
                true
                ? 0
                : 1000,
          },
        ]),
      ),
    });
    if (!fixture?.reopening) {
      store.bootstrap({
        sellers,
        users,
        offers,
        products: catalog.products.map((p) => demoProduct(p.id)),
      });
      // Populate only this disposable test shop. Every decision is made through, and logged by, the ordinary store operations.
      const manager = store.createSession("admin").token;
      for (const s of sellers)
        if (s !== invited) store.approve(manager, s.id, "approved");
      store.logout(manager);
      for (const o of catalog.offers.filter((o) => o.state !== "published")) {
        const user = store.createSession(o.storeId).token;
        const draft = store.setPrice(user, o.id, o.priceCents, 1);
        if (o.state === "review") store.submitOffer(user, o.id, draft.version);
        store.logout(user);
      }
      if (
        store.catalog().length !==
        catalog.offers.filter((o) => o.state === "published").length
      )
        throw Error("Unexpected catalog projection");
      if (book) installMatchBook(store, book);
    }
    if (merchantCheck) {
      store.testInvoicing = installInvoiceRoutes(store);
      store.testReturnScans = installReturnScans(store);
    }
    fixture?.finish();
    return {
      store,
      users,
      ...(book && { catalogReview: labCatalogReview(store) }),
      close,
      provider: bank.provider,
      ...(dayCheck && { statement: bank.statement }),
      ...(shortfallCheck && { balances: bank.balances }),
    };
  } catch (error) {
    close();
    throw error;
  }
}
