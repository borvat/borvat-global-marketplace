/** Route selection for the explicitly enabled disposable lab. No accounting
 * sequence or legal document is allocated here. An accepted order retains
 * exactly one (seller, company, version, issuer) assignment on each portion. */
import { fail } from "./commerce-errors.mjs";
const invalid = () => fail("INVOICE_ROUTE_REQUIRED", 409);
function verified(value) {
  if (
    !value ||
    !["delegated", "seller"].includes(value.route) ||
    !Number.isSafeInteger(value.version) ||
    value.version < 0 ||
    (value.route === "delegated" && value.version === 0)
  )
    invalid();
  return { route: value.route, version: value.version };
}
export function installInvoiceRoutes(store) {
  if (
    store.checkoutPolicy !== "separate" ||
    !store.testFees ||
    !store.testMailbox
  )
    invalid();
  const db = store.db;
  db.exec(`
 CREATE TABLE IF NOT EXISTS test_invoice_choices(
    seller TEXT NOT NULL REFERENCES sellers(id), company TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>0),
    actor TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL,
    route TEXT NOT NULL CHECK(route IN ('seller','delegated')), acknowledged INTEGER NOT NULL CHECK(acknowledged=1),
    PRIMARY KEY(seller,version));
 CREATE TABLE IF NOT EXISTS test_invoice_bindings(
    order_id TEXT NOT NULL, seller TEXT NOT NULL, company TEXT NOT NULL, route TEXT NOT NULL,version INTEGER NOT NULL,
    PRIMARY KEY(order_id,seller), FOREIGN KEY(order_id,seller) REFERENCES portions(order_id,seller));
 CREATE TRIGGER IF NOT EXISTS test_assign_issuer AFTER INSERT ON portions
 BEGIN
   INSERT INTO test_invoice_bindings(order_id,seller,company,route,version)
     VALUES(NEW.order_id,NEW.seller,NEW.company,
       COALESCE((SELECT route FROM test_invoice_choices WHERE seller=NEW.seller AND company=NEW.company ORDER BY version DESC LIMIT 1),'seller'),
       COALESCE((SELECT MAX(version) FROM test_invoice_choices WHERE seller=NEW.seller AND company=NEW.company),0));
 END;`);
  const shop = (token) => {
    const who = store.require(token, "seller");
    const current = db
      .prepare("SELECT id,company,state FROM sellers WHERE id=?")
      .get(who.seller);
    if (current?.state !== "approved") fail("FORBIDDEN", 403);
    return { ...current, actor: who.user };
  };
  const current = (row) =>
    verified(
      db
        .prepare(
          "SELECT route,version FROM test_invoice_choices WHERE seller=? AND company=? ORDER BY version DESC LIMIT 1",
        )
        .get(row.id, row.company) ?? { route: "seller", version: 0 },
    );
  function intent(order, seller, company) {
    const bound = db
      .prepare(
        "SELECT route,version FROM test_invoice_bindings WHERE order_id=? AND seller=? AND company=?",
      )
      .get(order, seller, company);
    const choice = verified(bound);
    if (
      choice.version &&
      !db
        .prepare(
          "SELECT 1 FROM test_invoice_choices WHERE seller=? AND company=? AND version=? AND route=? AND acknowledged=1",
        )
        .get(seller, company, choice.version, choice.route)
    )
      invalid();
    return { ...choice, company, seller, order };
  }
  function verify(request, proof) {
    if (
      !request ||
      !proof ||
      proof.route !== request.route ||
      proof.version !== request.version ||
      proof.order !== request.order ||
      proof.seller !== request.seller ||
      proof.company !== request.company
    )
      invalid();
  }
  function configure(token, body) {
    return store.tx(() => {
      const row = shop(token);
      if (
        !body ||
        Object.keys(body).sort().join(",") !==
          "acknowledged,route,seller,version" ||
        body.acknowledged !== true ||
        !["seller", "delegated"].includes(body.route)
      )
        fail("INVALID_INVOICE_CHOICE", 422);
      if (body.seller !== row.id) fail("FORBIDDEN", 403);
      const old = current(row);
      if (body.version !== old.version || body.route === old.route)
        fail("INVOICE_CHOICE_CHANGED", 409);
      const version = old.version + 1;
      db.prepare("INSERT INTO test_invoice_choices VALUES(?,?,?,?,?,?,1)").run(
        row.id,
        row.company,
        version,
        row.actor,
        store.now(),
        body.route,
      );
      store.audit(row.actor, "test-invoice-route", row.id, {
        company: row.company,
        route: body.route,
        version,
      });
      return current(row);
    });
  }
  function documents(order, part) {
    const invoice = part.references.invoice;
    const source = intent(order, part.sellerId, part.company);
    const result = {
      route: source.route,
      shop: db
        .prepare("SELECT name FROM sellers WHERE id=? AND company=?")
        .get(source.seller, source.company)?.name,
    };
    if (!result.shop) invalid();
    if (!invoice) return result;
    function evidence(doc) {
      verify(source, doc.testIssuer);
      if (
        !doc.reference ||
        doc.currency !== "EUR" ||
        !Number.isSafeInteger(doc.totalCents) ||
        doc.totalCents <= 0
      )
        invalid();
      return { id: doc.reference, totalCents: doc.totalCents };
    }
    const credits = [
      ...(part.priorReturns ?? []).map((r) => r.credit),
      ...(part.references.credit ? [part.references.credit] : []),
    ];
    if (credits.some((c) => c?.invoiceReference !== invoice.reference))
      invalid();
    return {
      ...result,
      invoice: evidence(invoice),
      credits: credits.map(evidence),
    };
  }
  function list(token) {
    return store.tx(() => {
      const row = shop(token);
      const orders = db
        .prepare(
          `SELECT b.order_id,o.created FROM test_invoice_bindings b
       JOIN orders o ON o.id=b.order_id JOIN portions p ON p.order_id=o.id AND p.seller=b.seller AND p.company=b.company
       WHERE b.seller=? AND b.company=? AND p.state NOT IN ('cancelled','reservation_rejected')
       ORDER BY o.created DESC,o.id LIMIT 2001`,
        )
        .all(row.id, row.company);
      if (orders.length > 2000) invalid();
      return {
        seller: row.id,
        company: row.company,
        ...current(row),
        orders: orders.map(({ order_id, created }) => {
          const p = store.order(token, order_id).portions[0];
          if (p.sellerId !== row.id || p.company !== row.company) invalid();
          return { order: order_id, created, ...p.testDocuments };
        }),
      };
    });
  }
  return {
    scope: "isolated-invoice-route-v1",
    settings: (token) => current(shop(token)),
    list,
    configure,
    intent,
    verify,
    documents,
  };
}
