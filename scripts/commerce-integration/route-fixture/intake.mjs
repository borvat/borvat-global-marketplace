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
  if (name === "profiles" && method === "update") {
    if (
      !s.approved ||
      !sample.tables.user_roles.some(
        (r) => r.user_id === user && r.role === "seller",
      )
    )
      return refuse();
    const match = rows.find(
      (p) =>
        p.id === user &&
        ["id", "seller_shop_name", "updated_at"].every((k) =>
          filters.some(
            ([op, key, v]) => op === "eq" && key === k && v === p[k],
          ),
        ),
    );
    if (!match || Object.keys(payload).join() !== "seller_shop_name")
      return refuse();
    Object.assign(match, payload, { updated_at: new Date().toISOString() });
    if (s.lost === "profiles") throw Error("private fixture dropped reply");
    return success;
  }
  throw Error("Unexpected member write");
}
