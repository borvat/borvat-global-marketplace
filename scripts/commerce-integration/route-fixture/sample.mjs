/* Synthetic account and query double for the route components. It never
 * creates a Supabase client, receives keys, writes files or makes requests. */
import { startIntake, intakeRpc, changeMember } from "./intake.mjs";
const profiles = [
  { id: "seller-a", seller_shop_name: "Noord Test" },
  { id: "seller-b", seller_shop_name: "Linde Test" },
];
const products = ["Beker", "Vaas", "Lepel", "Bord", "Kussen", "Tas", "Mat"].map(
  (title, i) => ({
    id: "p" + i,
    title,
    price_cents: 1295 + i * 30,
    category_id: "c1",
    seller_id: "seller-a",
    stock: 4,
    is_draft: i === 6,
    is_active: i !== 5,
    image_url: null,
  }),
);
const link = {
  seller_id: "seller-a",
  commerce_seller_id: "shop-a",
  product_id: "p0",
  offer_id: "o1",
  sku_id: "a-1",
  variant_name: "Blauw",
  pack_quantity: 2,
};
const prior = "2026-01-01T10:00:00Z";
const after = "2035-01-01T10:00:00Z";
const registry = {
  ...link,
  title: "Beker",
  price_cents: 1295,
  stock_quantity: 3,
  offer_state: "published",
  approved_at: prior,
  approved_until: after,
  description: null,
  image_url: "data:,fixture",
  highlights: [],
  approved_claims: ["Glas"],
  pre_purchase_answer: null,
};
const inventory = {
  ...link,
  price_cents: 1295,
  offer_state: "published",
  available_quantity: 2,
  is_low_stock: true,
};
const tables = {
  products,
  profiles: [],
  public_seller_names_v1: profiles,
  categories: [{ id: "c1", slug: "thuis", name: "Thuis" }],
  cart_items: [
    { id: "line-b", user_id: "buyer-b", product_id: "p1", quantity: 1 },
    { id: "old", user_id: "buyer-a", product_id: "p5", quantity: 1 },
  ],
  wishlist_items: [
    { id: "list-a", user_id: "buyer-a", product_id: "p1" },
    { id: "list-b", user_id: "buyer-b", product_id: "p2" },
  ],
  seller_commerce_identities: [
    { seller_id: "seller-a", commerce_seller_id: "shop-a", active: true },
    { seller_id: "seller-b", commerce_seller_id: "shop-b", active: true },
    { seller_id: "seller-a", commerce_seller_id: "off", active: false },
  ],
  seller_reel_entitlements: [
    {
      seller_id: "seller-a",
      tier: "vip",
      active: true,
      generations_used_this_month: 0,
      monthly_generation_limit: 3,
      current_period_start: prior,
      current_period_end: after,
    },
  ],
  reel_approved_offers: [
    registry,
    { ...registry, offer_id: "o2", variant_name: "Rood", sku_id: "a-2" },
    {
      ...registry,
      offer_id: "bad",
      seller_id: "seller-b",
      commerce_seller_id: "shop-b",
    },
    { ...registry, offer_id: "missing" },
    { ...registry, offer_id: "expired", approved_until: prior },
  ],
  offer_inventory_public: [
    inventory,
    { ...inventory, offer_id: "o2", variant_name: "Rood", sku_id: "a-2" },
    { ...inventory, offer_id: "bad", commerce_seller_id: "shop-b" },
    { ...inventory, offer_id: "expired" },
  ],
  product_reels: [
    {
      ...link,
      id: "video1",
      status: "published",
      rights_consent: true,
      price_cents_snapshot: 1295,
      source: "seller_upload",
      variant: null,
      title: "Beker",
      caption: "Glas",
      moderation_reasons: [],
      created_at: prior,
      updated_at: prior,
    },
  ],
  seller_trust_badge_public: [
    {
      seller_id: "seller-a",
      commerce_seller_id: "shop-a",
      active: true,
      expires_at: after,
      criteria: [
        "identity",
        "stock",
        "shipping",
        "returns",
        "compliance_documents",
      ],
    },
  ],
};
let user = "buyer-a";
let sequence = 0;
const listeners = new Set();
export const sample = {
  tables,
  log: [],
  rejectWrite: false,
  failReads: "",
  beginIntake() {
    startIntake(sample);
  },
  hold: null,
  release: null,
  account(next) {
    user = next;
    for (const fn of listeners)
      fn("TEST", next ? { user: { id: user } } : null);
  },
};
const own = () => user;
const pictures = new Map();
export const supabase = {
  storage: {
    from(name) {
      if (!sample.catalogue || name !== "product-images")
        throw Error("Unexpected bucket");
      return {
        async upload(path, data, opts) {
          sample.actions.push("upload");
          if (
            !path.startsWith(user + "/") ||
            opts?.upsert !== false ||
            pictures.has(path) ||
            sample.rejectUpload
          )
            return { error: { message: "private storage detail" }, data: null };
          pictures.set(path, data);
          return { error: null, data: { path } };
        },
        async download(path) {
          sample.actions.push("read image");
          return pictures.has(path)
            ? { error: null, data: pictures.get(path) }
            : { error: { message: "Missing" }, data: null };
        },
      };
    },
  },
  rpc(method, args, opts) {
    if (method === "public_seller_names_v1") {
      if (
        !opts?.get ||
        !Array.isArray(args.p_ids) ||
        !args.p_ids.length ||
        args.p_ids.length > 50
      )
        throw Error("name request");
      return Promise.resolve({
        error: null,
        data: tables.public_seller_names_v1.filter((row) =>
          args.p_ids.includes(row.id),
        ),
      });
    }
    if (method === "seller_list_workspaces" && sample.intake) {
      const result = intakeRpc(sample, user, method, args);
      const query = {
        order: () => query,
        range: (a, b) => ({
          ...result,
          count: result.data?.length ?? null,
          data: result.data?.slice(a, b + 1) ?? null,
        }),
      };
      return query;
    }
    return this.invoke(method, args);
  },
  async invoke(method, args) {
    if (sample.intake) return intakeRpc(sample, user, method, args);
    if (method === "seller_is_approved_for_publication" && sample.catalogue) {
      if (sample.noGate || args.p_seller_id !== user)
        return { data: null, error: { message: "unavailable" } };
      return { data: sample.eligible === true, error: null };
    }
    if (method === "decide_product_suggestion") {
      const row = tables.product_suggestions.find(
        (s) =>
          s.id === args._suggestion_id &&
          s.seller_id === user &&
          s.status === "pending",
      );
      sample.actions.push(["decision", args._suggestion_id, args._accept]);
      if (!row || sample.rejectWrite)
        return { error: { message: "private mutation error" }, data: null };
      if (sample.noConfirmation) return { error: null, data: {} };
      row.status = args._accept ? "accepted" : "rejected";
      const applied = args._accept
        ? { [row.suggestion_type]: row.suggested_value.value }
        : {};
      if (args._accept && row.suggestion_type === "price")
        applied.price_cents = row.suggested_value.price_cents;
      return {
        data: { ok: true, accepted: args._accept, applied },
        error: null,
      };
    }
    throw Error("Unexpected RPC");
  },
  auth: {
    async signInWithPassword() {
      sample.actions.push("login");
      return {
        data: { user: null, session: null },
        error: { message: "private fixture diagnostic" },
      };
    },
    async signUp({ options }) {
      sample.actions.push(["register", options.emailRedirectTo]);
      return { data: { user: { id: "new-test" }, session: null }, error: null };
    },
    oauth: {
      async getAuthorizationDetails(id) {
        return {
          data: {
            authorization_id: id,
            client: {
              id: "example",
              name: "Testassistent",
              logo_uri: "https://logo.invalid",
            },
            user: { id: user, email: "unused@example.invalid" },
            scope: sample.scopes ?? "openid profile email",
            redirect_uri: "https://agent.example.invalid/connect",
          },
          error: null,
        };
      },
      async approveAuthorization() {
        throw Error("Approval not expected");
      },
      async denyAuthorization(id, options) {
        sample.actions.push(["refuse", id, options.skipBrowserRedirect]);
        return {
          data: {
            redirect_url: "https://different.invalid/?error=access_denied",
          },
          error: null,
        };
      },
    },
    getUser: async () => ({
      data: { user: user ? { id: user } : null },
      error: null,
    }),
    onAuthStateChange(fn) {
      listeners.add(fn);
      return {
        data: {
          subscription: {
            unsubscribe() {
              listeners.delete(fn);
            },
          },
        },
      };
    },
  },
  from(name) {
    if (!Object.hasOwn(tables, name)) throw Error("Unexpected table " + name);
    let fields = "",
      settings = {},
      start = 0,
      end;
    const tests = [],
      ordering = [];
    let method = "read",
      payload = null;
    const query = {
      select(list, options) {
        fields = list;
        settings = options || {};
        return query;
      },
      is(k, v) {
        if (v !== null) throw Error("expected null");
        return query.eq(k, v);
      },
      eq(k, v) {
        tests.push(["eq", k, v]);
        return query;
      },
      ilike(k, v) {
        tests.push([
          "contains",
          k,
          v
            .slice(1, -1)
            .replace(/\\([\\_%])/g, "$1")
            .toLowerCase(),
        ]);
        return query;
      },
      gte(k, v) {
        tests.push(["gte", k, v]);
        return query;
      },
      lte(k, v) {
        tests.push(["lte", k, v]);
        return query;
      },
      lt(k, v) {
        tests.push(["lt", k, v]);
        return query;
      },
      neq(k, v) {
        tests.push(["neq", k, v]);
        return query;
      },
      in(k, v) {
        tests.push(["in", k, v]);
        return query;
      },
      order(k, { ascending = true } = {}) {
        if (sample.browse) ordering.push([k, ascending]);
        return query;
      },
      range(a, b) {
        start = a;
        end = b + 1;
        return query;
      },
      limit(n) {
        end = n;
        return query;
      },
      update(data) {
        method = "update";
        payload = data;
        return query;
      },
      delete() {
        method = "delete";
        return query;
      },
      insert(data) {
        method = "insert";
        payload = data;
        return query;
      },
      async single() {
        return execute("single");
      },
      async maybeSingle() {
        return execute("maybe");
      },
      then(resolve, reject) {
        return execute("all").then(resolve, reject);
      },
    };
    async function execute(mode) {
      const log = {
        name,
        method,
        fields,
        tests,
        user,
        hasScope:
          tests.some(
            ([op, k, id]) => op === "eq" && k === "user_id" && id === user,
          ) || payload?.user_id === user,
      };
      sample.log.push(log);
      const fail = { data: null, error: { message: "fixture failure" } };
      if (
        (sample.failReads === name && method === "read") ||
        (sample.rejectWrite && method !== "read")
      )
        return fail;
      if (sample.intake && method !== "read")
        return changeMember(sample, user, name, method, payload, tests);
      if (
        method !== "read" &&
        !(
          sample.operations &&
          name === "order_items" &&
          method === "update" &&
          ["id", "seller_id", "status", "updated_at"].every((k) =>
            tests.some(
              ([op, key, v]) =>
                op === "eq" && key === k && (k !== "seller_id" || v === user),
            ),
          ) &&
          Object.keys(payload).every((k) =>
            [
              "tracking_carrier",
              "tracking_code",
              "tracking_url",
              "status",
            ].includes(k),
          )
        ) &&
        !(
          sample.catalogue &&
          name === "products" &&
          ((method === "insert" && payload.seller_id === user) ||
            ((method === "update" || method === "delete") &&
              tests.some(
                ([op, key, v]) =>
                  op === "eq" && key === "seller_id" && v === user,
              ) &&
              tests.some(([op, key]) => op === "eq" && key === "updated_at")))
        ) &&
        (!["cart_items", "wishlist_items"].includes(name) || !log.hasScope)
      )
        throw Error("Unexpected change");
      const rows = tables[name];
      let matches = rows.filter((row) =>
        tests.every(([op, k, v]) =>
          op === "contains"
            ? row[k].toLowerCase().includes(v)
            : op === "eq"
              ? row[k] === v
              : op === "neq"
                ? row[k] !== v
                : op === "gte"
                  ? row[k] >= v
                  : op === "lt"
                    ? row[k] < v
                    : op === "lte"
                      ? row[k] <= v
                      : v.includes(row[k]),
        ),
      );
      if (ordering.length)
        matches.sort((a, b) => {
          for (const [k, asc] of ordering) {
            if (a[k] !== b[k]) return (a[k] > b[k] ? 1 : -1) * (asc ? 1 : -1);
          }
          return 0;
        });
      const count = matches.length;
      matches = matches.slice(start, end);
      if (method === "delete")
        tables[name] = rows.filter((r) => !matches.includes(r));
      if (method === "insert") {
        if (
          name !== "products" &&
          rows.some(
            (r) =>
              r.product_id === payload.product_id &&
              r.user_id === payload.user_id,
          )
        )
          return fail;
        const added =
          name === "products"
            ? {
                updated_at: new Date().toISOString(),
                ...payload,
                id: payload.id ?? crypto.randomUUID(),
              }
            : { ...payload, id: "new-" + ++sequence };
        if (name === "products" && rows.some((r) => r.id === added.id))
          return fail;
        rows.push(added);
        matches = [added];
      }
      if (method === "update")
        for (const row of matches) Object.assign(row, payload);
      if (name === "order_items" && method === "update") {
        for (const row of matches) row.updated_at = new Date().toISOString();
        if (sample.loseOrderReply) {
          sample.loseOrderReply = false;
          return fail;
        }
      }
      if (name === "products" && method !== "read" && method !== "delete") {
        if (sample.forceDraft)
          for (const row of matches) {
            row.is_active = false;
            row.is_draft = true;
          }
        if (sample.lostProductReceipt) {
          sample.lostProductReceipt = false;
          return fail;
        }
      }
      if (
        (mode === "single" && matches.length !== 1) ||
        (mode === "maybe" && matches.length > 1)
      )
        return fail;
      const projected = matches.map((row) => {
        const obj = { ...row };
        if (fields.includes("products("))
          obj.products =
            products.find(
              (item) => item.id === row.product_id && item.is_active,
            ) ?? null;
        return obj;
      });
      const response = structuredClone({
        data: settings.head
          ? null
          : mode === "all"
            ? projected
            : (projected[0] ?? null),
        count,
        error: null,
      });
      if (
        sample.hold?.name === name &&
        sample.hold.user === user &&
        fields.startsWith(sample.hold.fields)
      ) {
        sample.hold = null;
        await new Promise((resolve) => {
          sample.release = () => {
            sample.release = null;
            resolve();
          };
        });
      }
      return response;
    }
    return query;
  },
};
export const account = own;
sample.actions = [];
export const lovable = {
  auth: {
    async signInWithOAuth() {
      sample.actions.push("google");
      throw Error("private fixture diagnostic");
    },
  },
};
export const getPublishedReelMediaUrls = async ({ data }) =>
  Object.fromEntries(
    data.clips.map(({ id }, rank) => [
      id,
      {
        mediaUrl: window.sampleVideo,
        posterUrl: null,
        rank,
        validUntil: Date.now() + (sample.clipTTL ?? 3600000),
        lifetimeMs: sample.clipTTL ?? 3600000,
      },
    ]),
  );
const blocked = () => {
  throw Error("A real media action is outside this test");
};
export {
  blocked as requestReelUploadIntent,
  blocked as completeReelUploadIntent,
  blocked as queueVipReelGeneration,
  blocked as IsolatedBuyerApplication,
  blocked as InitialOfferSummary,
  blocked as readDocumentOffer,
};
