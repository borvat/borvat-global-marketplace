/** A local, invitation-only rehearsal. No document upload, registration checks,
 * legal verification, payout capability or external onboarding service. */
import { isCountry } from "../markets/index.mjs";
import { fail } from "./commerce-errors.mjs";

export const applicationTables = `
  CREATE TABLE IF NOT EXISTS shop_invitations (
    seller TEXT PRIMARY KEY REFERENCES sellers(id), invited INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS shop_application_steps (
    seller TEXT NOT NULL REFERENCES shop_invitations(seller), version INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('submitted','changes','accepted')),
    country TEXT NOT NULL, support TEXT NOT NULL, reason TEXT,
    actor TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL,
    PRIMARY KEY(seller,version)
  );
`;

// The last immutable step is the current state. Each decision belongs to the
// reviewed version. The operator projection never exposes another user's login.
const current = `SELECT i.seller, i.invited, s.name, s.company, s.state AS shopState,
  coalesce(a.version,0) AS version, coalesce(a.state,'invited') AS state,
  a.country, a.support, a.reason, a.actor, a.at
  FROM shop_invitations i JOIN sellers s ON s.id=i.seller
  LEFT JOIN shop_application_steps a ON a.seller=i.seller
  AND a.version=(SELECT max(version) FROM shop_application_steps WHERE seller=i.seller)`;

export function applications(store, token) {
  const actor = store.require(token);
  if (!["seller", "admin"].includes(actor.role)) fail("FORBIDDEN", 403);
  const rows =
    actor.role === "admin"
      ? store.db.prepare(current + " ORDER BY i.seller").all()
      : store.db.prepare(current + " WHERE i.seller=?").all(actor.seller);
  const history = store.db
    .prepare(`SELECT version,state,country,support,reason,at FROM shop_application_steps
    WHERE seller=? ORDER BY version DESC LIMIT 10`);
  return rows.map(({ actor: submitted, ...r }) => ({
    ...r,
    mayReview:
      r.state === "submitted" &&
      r.shopState === "review" &&
      actor.role === "admin" &&
      actor.seller !== r.seller &&
      actor.user !== submitted,
    recent: history.all(r.seller),
  }));
}

export function enrollmentRequired(db, seller) {
  return !!db
    .prepare(
      `SELECT 1 FROM shop_invitations i WHERE seller=?
    AND NOT EXISTS (SELECT 1 FROM shop_application_steps a WHERE a.seller=i.seller AND a.state='accepted')`,
    )
    .get(seller);
}

export function changeApplication(store, token, body, review = false) {
  const p = store.require(token, review ? "admin" : "seller");
  const allowed = review
    ? ["seller", "version", "decision", "reason", "checked"]
    : ["version", "country", "support", "terms", "returns"];
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowed.includes(key)) ||
    !Number.isSafeInteger(body.version) ||
    body.version < 0
  )
    fail("INVALID_APPLICATION", 422);
  const seller = review ? body.seller : p.seller;
  if (typeof seller !== "string" || seller.length > 128)
    fail("INVALID_APPLICATION", 422);
  return store.tx(() => {
    const prev = store.db.prepare(current + " WHERE i.seller=?").get(seller);
    if (!prev) fail("NOT_FOUND", 404);
    if (
      review &&
      (p.seller === seller ||
        (prev.state === "submitted" && prev.actor === p.user))
    )
      fail("INDEPENDENT_REVIEW_REQUIRED", 403);
    if (prev.version !== body.version) fail("STALE_APPLICATION", 409);
    if (prev.shopState !== "review") fail("INVALID_TRANSITION", 409);
    let state,
      reason = null;
    const country = review ? prev.country : body.country;
    const support = review ? prev.support : body.support;
    if (!isCountry(country) || !["nl", "de", "fr"].includes(support))
      fail("INVALID_APPLICATION", 422);
    if (review) {
      if (prev.state !== "submitted") fail("INVALID_TRANSITION", 409);
      if (
        body.decision === "accept" &&
        body.checked === true &&
        body.reason === undefined
      ) {
        state = "accepted";
        // This changes only the seller. Their first offer still requires an ordinary,
        // independent product, stock and publication decision.
        store.db
          .prepare("UPDATE sellers SET state='approved' WHERE id=?")
          .run(seller);
      } else if (
        body.decision === "revise" &&
        ["company", "returns", "support"].includes(body.reason) &&
        body.checked === undefined
      ) {
        state = "changes";
        reason = body.reason;
      } else fail("INVALID_APPLICATION", 422);
    } else {
      if (!["invited", "changes"].includes(prev.state))
        fail("INVALID_TRANSITION", 409);
      if (body.terms !== true || body.returns !== true)
        fail("INVALID_APPLICATION", 422);
      state = "submitted";
    }
    const version = prev.version + 1;
    store.db
      .prepare(
        "INSERT INTO shop_application_steps(seller,version,state,country,support,reason,actor,at) VALUES(?,?,?,?,?,?,?,?)",
      )
      .run(
        seller,
        version,
        state,
        country,
        support,
        reason,
        p.user,
        store.now(),
      );
    store.audit(p.user, "application-" + state, seller, {
      version,
      previous: prev.state,
      state,
      country,
      support,
      reason,
    });
    return { seller, version, state };
  });
}
