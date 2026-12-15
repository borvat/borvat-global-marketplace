/** Route selection for the explicitly enabled disposable lab. No accounting
 * sequence or legal document is allocated here. An accepted order retains
 * exactly one (seller, company, version, issuer) assignment on each portion. */
import { fail } from "./commerce-errors.mjs";
import { canonical, hash } from "./store.mjs";
import { readReferences } from "./return-series.mjs";
import { invoiceWeeks, unresolvedUsage } from "../markets/invoice-usage.mjs";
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
    const source = intent(order, part.sellerId, part.company);
    const name = db
      .prepare("SELECT name FROM sellers WHERE id=? AND company=?")
      .get(source.seller, source.company)?.name;
    return project(part, source, name);
  }
  function project(part, source, name) {
    const invoice = part.references.invoice;
    const result = { route: source.route, shop: name };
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
  // Show a calculation only when the applied original, issuer assignment,
  // command journal and audit agree. Never derive issue time from an order
  // date, payment, warehouse action, acknowledgement or download.
  function usage(row, register) {
    const issued = [],
      verifiedOrders = new Set();
    const expected = new Map(
      register
        .filter((item) => item.route === "delegated" && item.invoice)
        .map((item) => [item.order, item]),
    );
    const entries = db
      .prepare(
        `SELECT c.id,c.state,c.external_key,c.payload_hash,c.envelope,c.result,
      p.order_id,json_extract(p.refs,'$.invoice') AS applied,
      EXISTS (SELECT 1 FROM audit a WHERE json_valid(a.change) AND a.action='invoice'
        AND a.resource=p.order_id AND json_extract(a.change,'$.seller')=p.seller
        AND json_extract(a.change,'$.command')=c.id) AS audited
      FROM channel_commands c JOIN portions p ON p.company=c.company
      AND p.order_id=json_extract(c.envelope,'$.payload.orderId') AND p.seller=json_extract(c.envelope,'$.payload.sellerId')
      JOIN test_invoice_bindings b ON b.order_id=p.order_id AND b.seller=p.seller AND b.company=p.company
      WHERE c.company=? AND p.seller=? AND c.source='borvat-test' AND c.operation='invoice'
      AND b.route='delegated' AND c.state<>'rejected' LIMIT 2001`,
      )
      .all(row.company, row.id);
    if (entries.length !== expected.size) return unresolvedUsage();
    for (const command of entries) {
      const { id, external_key: key, state, order_id: order } = command;
      const applied = expected.get(order);
      if (
        !applied ||
        state !== "completed" ||
        !command.audited ||
        verifiedOrders.has(order)
      )
        return unresolvedUsage();
      const event = JSON.parse(command.envelope),
        result = JSON.parse(command.result);
      const doc = result?.native;
      if (
        event?.mode !== "test" ||
        event.company_id !== row.company ||
        event.source !== "borvat-test" ||
        event.operation !== "invoice" ||
        event.external_key !== key ||
        event.command_id !== id ||
        event.idempotency_key !== id ||
        hash(canonical([row.company, "borvat-test", "invoice", key])) !== id ||
        !event.payload ||
        hash(canonical(event.payload)) !== command.payload_hash ||
        result?.commandId !== id ||
        result.status !== "completed" ||
        result.company !== row.company ||
        !Array.isArray(result.references) ||
        !result.references.includes(applied.invoice.id) ||
        !doc ||
        doc.reference !== applied.invoice.id ||
        doc.totalCents !== applied.invoice.totalCents ||
        !Number.isSafeInteger(doc.testIssuedAt) ||
        doc.testIssuedAt < applied.created ||
        canonical(doc) !== canonical(JSON.parse(command.applied)) ||
        !event.payload.invoiceSource ||
        !doc.testIssuer ||
        canonical(event.payload.invoiceSource) !== canonical(doc.testIssuer)
      )
        return unresolvedUsage();
      verifiedOrders.add(order);
      issued.push({ order, id: doc.reference, issuedAt: doc.testIssuedAt });
    }
    const preview = invoiceWeeks({
      company: row.company,
      seller: row.id,
      asOf: store.now(),
      issued,
    });
    // Decorate only the authenticated seller's document register, after
    // verifying the entire set. Keep the aggregate, buyer and admin responses
    // free of the supporting row data. No command, order or fixture is edited.
    if (preview.state === "ready")
      for (const { order, issuedAt } of issued)
        expected.get(order).issuedAt = issuedAt;
    return preview;
  }
  function list(token) {
    return store.tx(() => {
      const row = shop(token);
      const orders = db
        .prepare(
          `SELECT p.order_id,b.route,b.version,o.created,p.refs,s.name,c.acknowledged,
         EXISTS (SELECT 1 FROM json_each(o.body,'$.lines') line
           WHERE json_extract(line.value,'$.sellerId')=p.seller) AS participates
       FROM portions p JOIN orders o ON o.id=p.order_id
       JOIN sellers s ON s.id=p.seller AND s.company=p.company
       LEFT JOIN test_invoice_bindings b ON b.order_id=p.order_id AND b.seller=p.seller AND b.company=p.company
       LEFT JOIN test_invoice_choices c ON c.seller=b.seller AND c.company=b.company
         AND c.version=b.version AND c.route=b.route
       WHERE p.seller=? AND p.company=? AND p.state NOT IN ('cancelled','reservation_rejected')
       ORDER BY o.created DESC,o.id LIMIT 2001`,
        )
        .all(row.id, row.company);
      if (orders.length > 2000) invalid();
      // Avoid reconstructing every complete receipt, address, private
      // conversation and return view just to get a document identifier.
      const register = orders.map((item) => {
        const choice = verified(item);
        if (!item.participates || (choice.version && item.acknowledged !== 1))
          invalid();
        const source = {
          ...choice,
          company: row.company,
          seller: row.id,
          order: item.order_id,
        };
        const refs = readReferences(JSON.parse(item.refs));
        return {
          order: source.order,
          created: item.created,
          ...project(refs, source, item.name),
        };
      });
      return {
        seller: row.id,
        company: row.company,
        ...current(row),
        orders: register,
        usage: usage(row, register),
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
