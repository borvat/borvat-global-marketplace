/** Route selection for the explicitly enabled disposable lab. No accounting
 * sequence or legal document is allocated here. An accepted order retains
 * exactly one (seller, company, version, issuer) assignment on each portion. */
import { CommerceError, fail } from "./commerce-errors.mjs";
import { canonical, hash } from "./store.mjs";
import { nativeDocumentProof } from "./test-native-documents.mjs";
import { readReferences } from "./return-series.mjs";
import { invoiceWeeks, unresolvedUsage } from "../markets/invoice-usage.mjs";
import { registerPages } from "./invoice-pages.mjs";
import { deliveryBreakdown } from "../markets/test-credit.mjs";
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
// An order can be created in the same millisecond as a change of mandate.
// Audit sequence, assigned in the same SQLite transaction, is the ordering
// authority. Nothing is reconstructed from today's setting or the issue date.
function issuerTimeline(db) {
  const versions =
    db.prepare(`select version,company,actor,at,route,acknowledged
    from test_invoice_choices where seller=? order by version`);
  const records = db.prepare(`select seq,actor,at,change from audit
    where resource=? and action='test-invoice-route' order by seq`);
  return function timeline({ id, company }) {
    const choices = versions.all(id),
      events = records.all(id);
    if (choices.length !== events.length) invalid();
    const initial = { version: 0, route: "seller" };
    let last = initial;
    for (const [i, row] of choices.entries()) {
      const current = verified(row),
        entry = events[i];
      if (
        row.company !== company ||
        row.acknowledged !== 1 ||
        current.version !== i + 1 ||
        current.route === last.route ||
        entry.actor !== row.actor ||
        !Number.isSafeInteger(row.at) ||
        !Number.isSafeInteger(entry.at) ||
        entry.at < row.at ||
        !Number.isSafeInteger(entry.seq) ||
        entry.seq < 1 ||
        entry.change !== canonical({ company, ...current })
      )
        invalid();
      last = current;
    }
    function assigned(row) {
      const { seq, quote_id, creation } = row;
      if (
        !Number.isSafeInteger(seq) ||
        seq < 1 ||
        !quote_id ||
        creation !== canonical({ quote: quote_id })
      )
        invalid();
      const choice = verified(row);
      const n = choice.version;
      // The assignment has to fall strictly after its own decision and
      // before the next one. Version zero is the historical merchant default.
      if (
        n > events.length ||
        choice.route !== (n ? choices[n - 1] : initial).route ||
        (n > 0 && events[n - 1].seq >= seq) ||
        (n < events.length && events[n].seq <= seq)
      )
        invalid();
      return choice;
    }
    return { current: last, assigned };
  };
}

// Private capability for the separate local company exercise. It cannot
// be supplied by an HTTP client or copied to a different store.
const originalReaders = new WeakMap();
export function testCompanyOriginals(store, token, company, seller, asOf) {
  const read = originalReaders.get(store);
  if (
    !read ||
    !store.db.isTransaction ||
    !Number.isSafeInteger(asOf) ||
    asOf !== store.now()
  )
    invalid();
  return read(token, company, seller, asOf);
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
 END;
 -- Preserve acknowledged choices as history even with recursive triggers off.
 CREATE TRIGGER IF NOT EXISTS test_invoice_choice_no_edit BEFORE UPDATE ON test_invoice_choices
 BEGIN SELECT RAISE(ABORT,'IMMUTABLE_INVOICE_CHOICE'); END;
 CREATE TRIGGER IF NOT EXISTS test_invoice_choice_no_delete BEFORE DELETE ON test_invoice_choices
 BEGIN SELECT RAISE(ABORT,'IMMUTABLE_INVOICE_CHOICE'); END;
 CREATE TRIGGER IF NOT EXISTS test_invoice_choice_no_replace BEFORE INSERT ON test_invoice_choices
 WHEN EXISTS(SELECT 1 FROM test_invoice_choices WHERE
   (seller=NEW.seller AND version=NEW.version) OR rowid=NEW.rowid)
 BEGIN SELECT RAISE(ABORT,'IMMUTABLE_INVOICE_CHOICE'); END;`);
  const shop = (token) => {
    const who = store.require(token, "seller");
    const current = db
      .prepare("SELECT id,company,state FROM sellers WHERE id=?")
      .get(who.seller);
    if (current?.state !== "approved") fail("FORBIDDEN", 403);
    return { ...current, actor: who.user };
  };
  const timeline = issuerTimeline(db);
  const current = (row) => timeline(row).current;
  const accepted =
    db.prepare(`select b.route,b.version,o.quote_id,a.seq,a.change as creation
    from test_invoice_bindings b
    join orders o on o.id=b.order_id
    join audit a on a.resource=o.id and a.action='order-created'
    where b.order_id=? and b.seller=? and b.company=?`);
  function intent(order, seller, company) {
    const rows = accepted.all(order, seller, company);
    if (rows.length !== 1) invalid();
    const choice = timeline({ id: seller, company }).assigned(rows[0]);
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
      proof.company !== request.company ||
      Object.keys(proof).sort().join(",") !==
        "company,order,route,seller,version"
    )
      invalid();
  }
  // Contract of the two test issuers only. Neither an acknowledgement
  // nor a matching route proves the amount, document identity or issue time.
  const creation = db.prepare("select created from orders where id=?");
  function confirm(action, id, payload, result, asOf = store.now()) {
    const source = payload.invoiceSource;
    const doc = result.native;
    verify(source, doc?.testIssuer);
    const prefix =
      source.route === "delegated" ? "TEST-ACCOUNTING" : "TEST-SELLER-ERP";
    const proof = nativeDocumentProof(
      store.receivers,
      action,
      id,
      payload,
      result,
    );
    const reference =
      proof?.reference ??
      prefix + (action === "invoice" ? "-INV-" : "-CR-") + id;
    if (
      !["invoice", "credit"].includes(action) ||
      source.seller !== payload.sellerId ||
      source.order !== payload.orderId ||
      result.commandId !== id ||
      result.company !== source.company ||
      result.status !== "completed" ||
      !Array.isArray(result.references) ||
      result.references.length !== 1 ||
      result.references[0] !== reference ||
      doc.reference !== reference ||
      doc.currency !== "EUR" ||
      !Number.isSafeInteger(doc.totalCents) ||
      doc.totalCents <= 0
    )
      invalid();
    if (action === "credit") {
      if (
        !payload.references?.invoice?.reference ||
        doc.invoiceReference !== payload.references.invoice.reference
      )
        invalid();
      return;
    }
    const created = creation.get(source.order)?.created;
    if (
      !Number.isSafeInteger(created) ||
      !Number.isSafeInteger(doc.testIssuedAt) ||
      doc.testIssuedAt < created ||
      // The issuer and the programmed handover calendar are separate.
      // Weekly usage still compares the issue instant to its own cutoff.
      doc.testIssuedAt > (proof?.observedAt ?? asOf)
    )
      invalid();
    if (!Array.isArray(payload.lines) || !payload.lines.length) invalid();
    let subtotal = 0;
    for (const line of payload.lines) {
      if (
        !line ||
        line.company !== source.company ||
        line.sellerId !== source.seller ||
        !Number.isSafeInteger(line.unitPriceCents) ||
        line.unitPriceCents <= 0 ||
        !Number.isSafeInteger(line.quantity) ||
        line.quantity <= 0
      )
        invalid();
      subtotal += line.unitPriceCents * line.quantity;
    }
    if (
      !deliveryBreakdown(subtotal, doc) ||
      doc.shippingCents !== (payload.deliveryCharge?.shippingCents ?? 0) ||
      canonical(doc.shippingBasis ?? null) !==
        canonical(payload.deliveryCharge?.shippingBasis ?? null)
    )
      invalid();
  }
  // Reconcile exactly one immutable application with its original command.
  // Read only this order's audit rows and journal entries by primary key.
  // An unrelated pending credit never changes an original's weekly position.
  const history =
    db.prepare(`SELECT a.change,a.action,c.id,c.state,c.external_key,c.payload_hash,c.envelope,c.result
    FROM audit a LEFT JOIN channel_commands c
      ON c.id=json_extract(a.change,'$.command') AND c.operation=a.action
        AND c.company=? AND c.source='borvat-test'
    WHERE a.resource=? AND a.action IN ('invoice','credit')
      AND json_valid(a.change) AND json_extract(a.change,'$.seller')=? ORDER BY a.seq`);
  function recorded(command, source, action, doc, round, asOf) {
    const { id, external_key: key, state, change } = command;
    if (
      !doc ||
      !id ||
      state !== "completed" ||
      command.action !== action ||
      change !==
        canonical({
          seller: source.seller,
          ...(round > 1 && { round }),
          command: id,
          references: [doc.reference],
        })
    )
      invalid();
    const event = JSON.parse(command.envelope);
    const result = JSON.parse(command.result);
    if (
      event?.mode !== "test" ||
      event.company_id !== source.company ||
      event.source !== "borvat-test" ||
      event.operation !== action ||
      event.external_key !== key ||
      event.command_id !== id ||
      event.idempotency_key !== id ||
      hash(canonical([source.company, "borvat-test", action, key])) !== id ||
      !event.payload ||
      hash(canonical(event.payload)) !== command.payload_hash ||
      (event.payload.returnRound ?? 1) !== round ||
      !result?.native ||
      canonical(result.native) !== canonical(doc)
    )
      invalid();
    verify(source, event.payload.invoiceSource);
    confirm(action, id, event.payload, result, asOf);
  }
  function checkDocumentState(refs, state) {
    // Deleting an application row and its projected document together must
    // not let an invoiced portion enqueue an unbound receipt or refund.
    const invoiced = [
      "invoiced",
      "receipted",
      "return_requested",
      "returned",
      "credited",
      "refund_recorded",
    ].includes(state);
    const credited = state === "credited" || state === "refund_recorded";
    if (invoiced !== Boolean(refs.invoice) || credited !== Boolean(refs.credit))
      invalid();
  }
  function applied(source, refs, state) {
    checkDocumentState(refs, state);
    const entries = history.all(source.company, source.order, source.seller);
    const credits = [
      ...(refs.priorReturns ?? []).map((item) => item.credit),
      ...(refs.credit ? [refs.credit] : []),
    ];
    if (!refs.invoice) {
      if (entries.length || credits.length) invalid();
      return;
    }
    if (entries.length !== 1 + credits.length) invalid();
    try {
      const asOf = store.now();
      recorded(entries[0], source, "invoice", refs.invoice, 1, asOf);
      for (const [index, doc] of credits.entries()) {
        if (doc?.invoiceReference !== refs.invoice.reference) invalid();
        recorded(entries[index + 1], source, "credit", doc, index + 1, asOf);
      }
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof CommerceError)
        invalid();
      throw error;
    }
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
  function usage(row, register, asOf, originals) {
    const issued = [],
      verifiedOrders = new Set();
    const expected = new Map(
      register
        .filter(
          (item) => (originals || item.route === "delegated") && item.invoice,
        )
        .map((item) => [item.order, item]),
    );
    // Keep an unexplained non-rejected invoice visible even after losing its
    // order, company assignment or valid payload. An inner join here would
    // turn incomplete evidence into a seemingly complete zero-fee week.
    const entries = db
      .prepare(
        `SELECT c.id,c.state,c.external_key,c.payload_hash,c.envelope,c.result,
      p.order_id,json_extract(p.refs,'$.invoice') AS applied,
      b.version, c.operation AS action,
      (SELECT CASE WHEN count(*)=1 THEN min(a.change) END FROM audit a
        WHERE a.action='invoice' AND a.resource=p.order_id AND json_valid(a.change)
        AND json_extract(a.change,'$.seller')=p.seller) AS change
      FROM channel_commands c LEFT JOIN portions p ON p.company=c.company AND p.seller=?
      AND p.order_id=CASE WHEN json_valid(c.envelope) THEN json_extract(c.envelope,'$.payload.orderId') END
      AND p.seller=CASE WHEN json_valid(c.envelope) THEN json_extract(c.envelope,'$.payload.sellerId') END
      LEFT JOIN test_invoice_bindings b ON b.order_id=p.order_id AND b.seller=p.seller AND b.company=p.company
      WHERE c.company=? AND c.source='borvat-test' AND c.operation='invoice'
      AND (?=1 OR b.route IS NULL OR b.route<>'seller') AND c.state<>'rejected'`,
      )
      .iterate(row.id, row.company, originals ? 1 : 0);
    for (const command of entries) {
      const order = command.order_id;
      const item = expected.get(order);
      if (!item || verifiedOrders.has(order)) return unresolvedUsage();
      let doc;
      try {
        doc = JSON.parse(command.applied);
        if (
          !doc ||
          doc.reference !== item.invoice.id ||
          doc.totalCents !== item.invoice.totalCents
        )
          return unresolvedUsage();
        const source = {
          seller: row.id,
          company: row.company,
          order,
          route: item.route,
          version: command.version,
        };
        recorded(command, source, "invoice", doc, 1, asOf);
      } catch (error) {
        if (error instanceof CommerceError || error instanceof SyntaxError)
          return unresolvedUsage();
        throw error;
      }
      verifiedOrders.add(order);
      const original = { order, id: doc.reference, issuedAt: doc.testIssuedAt };
      if (item.route === "delegated") issued.push(original);
      if (originals)
        originals.push({
          ...original,
          createdAt: item.created,
          mode: item.route === "delegated" ? "delegated" : "own",
        });
    }
    if (verifiedOrders.size !== expected.size) return unresolvedUsage();
    const preview = invoiceWeeks({
      company: row.company,
      seller: row.id,
      asOf,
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
  function load(row, asOf, originals) {
    const history = timeline(row),
      seen = new Set();
    const orders = db
      .prepare(
        `SELECT p.order_id,p.state,p.company,b.route,b.version,o.created,p.refs,s.name,o.quote_id,a.seq,a.change as creation,
         EXISTS (SELECT 1 FROM json_each(o.body,'$.lines') line
           WHERE json_extract(line.value,'$.sellerId')=p.seller AND json_extract(line.value,'$.company')=p.company) AS participates
       FROM portions p LEFT JOIN orders o ON o.id=p.order_id
       LEFT JOIN sellers s ON s.id=p.seller AND s.company=p.company
       LEFT JOIN test_invoice_bindings b ON b.order_id=p.order_id AND b.seller=p.seller AND b.company=p.company
       LEFT JOIN audit a ON a.resource=p.order_id AND a.action='order-created'
       WHERE p.seller=? AND p.state NOT IN ('cancelled','reservation_rejected')
       ORDER BY o.created DESC,o.id`,
      )
      .iterate(row.id);
    // Avoid reconstructing every complete receipt, address, private
    // conversation and return view just to get a document identifier.
    const register = [];
    for (const item of orders) {
      if (
        item.company !== row.company ||
        !item.participates ||
        seen.has(item.order_id)
      )
        invalid();
      seen.add(item.order_id);
      const choice = history.assigned(item);
      const source = {
        ...choice,
        company: row.company,
        seller: row.id,
        order: item.order_id,
      };
      const refs = readReferences(JSON.parse(item.refs));
      checkDocumentState(refs.references, item.state);
      register.push({
        order: source.order,
        created: item.created,
        ...project(refs, source, item.name),
      });
    }
    return {
      seller: row.id,
      company: row.company,
      ...history.current,
      orders: register,
      usage: usage(row, register, asOf, originals),
    };
  }
  const profile = {
    scope: "isolated-invoice-route-v1",
    settings: (token) => store.tx(() => current(shop(token))),
    list: (token) => store.tx(() => load(shop(token), store.now())),
    ...registerPages(store, shop, load),
    configure,
    intent,
    applied,
    confirm,
    documents,
  };
  originalReaders.set(store, (token, company, seller, asOf) => {
    const row = shop(token);
    if (
      store.testInvoicing !== profile ||
      store.db !== db ||
      row.id !== seller ||
      row.company !== company
    )
      invalid();
    const originals = [];
    const result = load(row, asOf, originals);
    // Each disposable shard retains its one-shop-per-company invariant.
    // Count directly from the journal as well, so a detached command or a
    // missing join cannot become an apparent zero in a company comparison.
    const all = db
      .prepare(
        `select count(*) n from channel_commands
      where company=? and source='borvat-test' and operation='invoice' and state<>'rejected'`,
      )
      .get(company);
    if (result.usage.state !== "ready" || all.n !== originals.length) invalid();
    return { company, store: seller, asOf, originals };
  });
  return profile;
}
