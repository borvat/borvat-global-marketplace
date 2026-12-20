// Narrow fake of the account, membership and application RPC contracts.
// Drop acknowledgements separately from failed writes, as in the domain cases.
export const owner = "a0000000-0000-4000-8000-000000000018";
export const alternate = "b0000000-0000-4000-8000-000000000019";
export function startIntake(sample) {
  const session = {
    owner,
    alternate,
    drafts: {},
    calls: [],
    replies: [],
    fail: "",
    lost: "",
    revision: 0,
    choice: null,
    listed: false,
  };
  sample.intake = session;
  sample.tables.companies = [];
  sample.tables.user_roles = [];
  sample.tables.profiles = [
    { id: owner, seller_shop_name: null, updated_at: new Date().toISOString() },
  ];
  sample.account(owner);
}
export function intakeRpc(sample, user, method, args) {
  const s = sample.intake;
  const table = sample.tables;
  const refuse = () => ({
    error: { message: "private fixture diagnostic" },
    data: null,
  });
  const ok = (data) => ({ data: structuredClone(data), error: null });
  s.calls.push(method);
  if (s.fail === method) return refuse();
  if (
    ["admin_list_seller_applications", "review_seller_application_v2"].includes(
      method,
    )
  ) {
    if (user !== s.alternate) return refuse();
    return inspectFixture(s, method, args, ok, refuse);
  }
  if (user !== s.owner)
    return method === "seller_list_workspaces" ? ok([]) : refuse();
  if (method === "seller_list_workspaces")
    return ok(
      table.companies
        .filter((c) => c.owner_user_id === user)
        .map((c) => ({
          company_id: c.id,
          company_name: c.name,
          store_id: null,
          store_name: null,
          store_slug: null,
          store_status: null,
        })),
    );
  if (method === "seller_is_approved_for_publication")
    return ok(args.p_seller_id === user && s.approved === true);
  if (
    method === "seller_name_state_v1" ||
    method === "seller_set_public_name_v1"
  ) {
    const current = table.profiles.find((r) => r.id === user);
    if (!current) return refuse();
    const eligible =
      s.approved === true &&
      table.user_roles.some((r) => r.user_id === user && r.role === "seller");
    if (method === "seller_name_state_v1")
      return ok({
        id: user,
        chosen: s.choice,
        revision: s.revision,
        eligible,
        visible: Boolean(
          eligible &&
          s.choice &&
          s.listed &&
          s.choice === current.seller_shop_name,
        ),
      });
    const name = args.p_display?.seller_shop_name;
    if (
      args.p_actor !== user ||
      args.p_seen !== current.updated_at ||
      args.p_previous !== current.seller_shop_name ||
      args.p_revision !== s.revision ||
      (name !== null ? !eligible || typeof name !== "string" : !s.choice)
    )
      return refuse();
    if (name !== null || current.seller_shop_name === s.choice) {
      current.seller_shop_name = name;
      current.updated_at = new Date().toISOString();
    }
    s.choice = name;
    s.revision++;
    s.replies.push(method);
    return s.lost === method ? refuse() : ok(s.revision);
  }
  if (method === "grant_seller_role_from_approved_application") {
    if (!s.approved) return refuse();
    if (!table.user_roles.length)
      table.user_roles.push({ user_id: user, role: "seller" });
    return ok(null);
  }
  const id = args.p_company_id;
  if (!table.companies.some((c) => c.id === id && c.owner_user_id === user))
    return refuse();
  s.drafts[id] ??= {
    legal: { company_id: id, verification_status: null },
    app: null,
  };
  const draft = s.drafts[id];
  if (method === "seller_get_legal_identity") return ok(draft.legal);
  if (method === "seller_get_application") return ok(draft.app);
  const fields = Object.fromEntries(
    Object.entries(args).map(([k, v]) => [k.substring(2), v]),
  );
  const stamp = new Date().toISOString();
  if (method === "seller_upsert_legal_identity") {
    draft.legal = {
      ...fields,
      verification_status: "draft",
      editable: true,
      identifiers: draft.legal.identifiers || [],
    };
  } else if (method === "seller_upsert_legal_identifier") {
    const {
      identifier_type: type,
      display_value,
      country_code: country,
    } = fields;
    if (draft.legal.registration_country !== country || !display_value || !type)
      return refuse();
    const ids = draft.legal.identifiers;
    draft.legal.identifiers = [
      ...ids.filter((i) => i.type !== type),
      {
        id: crypto.randomUUID(),
        type,
        display_value,
        country,
        status: "active",
        verification_status: "unverified",
      },
    ].sort((a, b) => a.type.localeCompare(b.type));
  } else if (method === "seller_upsert_application") {
    draft.app = {
      ...fields,
      status: "draft",
      id: draft.app?.id ?? crypto.randomUUID(),
      updated_at: stamp,
      history: [
        { event_type: "created", occurred_at: stamp, to_status: "draft" },
      ],
    };
  } else if (
    method === "seller_submit_application" ||
    method === "seller_request_market_review_v1"
  ) {
    const nl = draft.legal.registration_country === "NL";
    if (
      nl !== (method === "seller_submit_application") ||
      draft.app.status !== "draft"
    )
      return refuse();
    if (
      !nl &&
      (fields.application_id !== draft.app.id ||
        fields.application_updated_at !== draft.app.updated_at ||
        fields.identity.legal_name !== draft.legal.legal_name)
    )
      return refuse();
    draft.app.status = "submitted";
    draft.app.updated_at = stamp;
    draft.app.history.unshift({
      event_type: "submitted",
      occurred_at: stamp,
      to_status: "submitted",
    });
    draft.legal.verification_status = "submitted";
    draft.legal.editable = false;
  } else if (method === "seller_reopen_application_v1") {
    if (
      draft.app.id !== fields.application_id ||
      draft.app.updated_at !== fields.application_updated_at ||
      draft.app.status !== "rejected" ||
      draft.legal.verification_status !== "rejected"
    )
      return refuse();
    draft.legal.verification_status = "draft";
    draft.legal.editable = true;
    draft.app.status = "draft";
    draft.app.updated_at = stamp;
    draft.app.history.unshift({
      event_type: "reopened",
      occurred_at: stamp,
      to_status: "draft",
    });
  } else throw Error("Unexpected test method");
  s.replies.push(method);
  if (s.lost === method) return refuse();
  return ok(method.includes("legal") ? draft.legal : draft.app);
}

export function changeMember(sample, user, name, method, payload, filters) {
  const rows = sample.tables[name],
    s = sample.intake;
  const refuse = () => ({
    error: { message: "private fixture diagnostic" },
    data: null,
  });
  if (!s || user !== s.owner) return refuse();
  const success = { data: null, error: null };
  if (name === "companies" && method === "insert") {
    if (
      !payload.id ||
      payload.owner_user_id !== user ||
      rows.some((r) => r.id === payload.id)
    )
      return refuse();
    rows.push({ ...payload });
    if (s.lost === "companies") throw Error("private fixture dropped reply");
    return success;
  }
  throw Error("Unexpected member write");
}

function inspectFixture(s, method, args, ok, refuse) {
  const [{ app: a, legal: l }] = Object.values(s.drafts);
  const row = {
    application_id: a.id,
    company_id: a.company_id,
    company_name: l.legal_name,
    legal_name: l.legal_name,
    registration_country: l.registration_country,
    store_id: a.store_id,
    store_name: null,
    status: a.status,
    legal_status: l.verification_status,
    submitted_at: a.history.find((e) => e.event_type === "submitted")
      .occurred_at,
    updated_at: a.updated_at,
  };
  if (method === "admin_list_seller_applications")
    return ok(args.p_status === row.status && args.p_offset === 0 ? [row] : []);
  if (
    row.application_id !== args.p_application_id ||
    row.company_id !== args.p_company_id ||
    row.updated_at !== args.p_application_updated_at
  )
    return refuse();
  const facts = Object.fromEntries(
    [
      "registration_country",
      "legal_entity_type",
      "legal_name",
      "address_line1",
      "address_line2",
      "postal_code",
      "city",
      "region",
      "address_country",
      "verification_status",
      "identifiers",
    ].map((k) => [k, l[k]]),
  );
  if (args.p_action === "inspect")
    return ok({
      ...row,
      expected_monthly_orders: a.expected_monthly_orders,
      business_summary: a.business_summary,
      intended_categories: a.intended_categories,
      seller_note: a.seller_note,
      facts,
      history: a.history.map((e) => ({ actor_role: "seller", ...e })),
    });
  if (!args.p_confirmed || args.p_expected_facts?.legal_name !== l.legal_name)
    return refuse();
  const state = {
    start_review: "under_review",
    reject: "rejected",
    approve: "approved",
  }[args.p_action];
  if (
    !state ||
    a.status !== (state === "under_review" ? "submitted" : "under_review")
  )
    return refuse();
  a.status = state;
  a.updated_at = new Date(
    new Date(row.updated_at).valueOf() + 4000,
  ).toISOString();
  a.history.unshift({
    event_type: state,
    actor_role: "seller_verification_reviewer",
    to_status: state,
    occurred_at: a.updated_at,
    reason: args.p_reason,
  });
  if (state === "rejected") a.rejection_reason = args.p_reason;
  l.verification_status = state;
  s.approved = state === "approved";
  s.replies.push(args.p_action);
  if (s.lost === method) return refuse();
  return ok({
    application_id: a.id,
    company_id: a.company_id,
    status: a.status,
    updated_at: a.updated_at,
    event_id: crypto.randomUUID(),
    action: args.p_action,
  });
}
