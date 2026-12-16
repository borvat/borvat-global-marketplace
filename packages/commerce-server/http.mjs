import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { SimulatedPaymentProvider } from "./payment-provider.mjs";
import { withdraw, captureNotice, seeWithdrawal } from "./withdrawal.mjs";
import { writeReview, decideReview } from "./product-reviews.mjs";
import { applications, changeApplication } from "./seller-applications.mjs";
import { sellerReport } from "./seller-report.mjs";
import { sellerOverview } from "./seller-settlement.mjs";
import { operatorRates, reviewRate } from "./delivery-review.mjs";
import { publicCatalog } from "./catalog.mjs";
import {
  recallProduct,
  acknowledgeRecall,
  buyerRecallSummary,
} from "./product-safety.mjs";
import { CommerceError } from "./commerce-errors.mjs";
import { buyerAnswers, orderQuery, orderWindow } from "./order-feed.mjs";
import { priceSheets, changePrices } from "./price-sheets.mjs";
import { updateCase } from "./support.mjs";
import { readQuestions, postQuestion } from "./questions.mjs";
import {
  readMerchantSupport,
  postMerchantSupport,
} from "./merchant-support.mjs";
import { simulateParcel } from "./test-shipments.mjs";
import { refundCredit, testCapture } from "./refunds.mjs";
import { commandReview, checkCommand } from "./command-review.mjs";
import { lateCases, settleExpired } from "./expired-payment.mjs";
import { reviewPayment } from "./payment-review.mjs";

// A stale-tab precondition for the synthetic connected app. This label is
// neither the HttpOnly cookie nor its database digest. Possession grants
// no access. Each handler still checks the current session and its scope.
const workspaceField = "x-borvat-test-workspace";
function workspaceLabel(token, principal) {
  if (principal?.role === "guest")
    return createHmac("sha256", token)
      .update("borvat-test-buyer-view-v1\n")
      .update(principal.owner)
      .digest("hex");
  if (!principal?.user) return null;
  return createHmac("sha256", token)
    .update("borvat-test-workspace-v1\n")
    .update(JSON.stringify([principal.user, principal.role, principal.seller]))
    .digest("hex");
}

async function readLimited(request, max = 16384) {
  if (Number(request.headers.get("content-length")) > max)
    throw new CommerceError("BODY_TOO_LARGE", 413);
  const reader = request.body?.getReader();
  const chunks = [];
  let length = 0;
  if (reader)
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > max) {
        await reader.cancel();
        throw new CommerceError("BODY_TOO_LARGE", 413);
      }
      chunks.push(value);
    }
  return Buffer.concat(chunks);
}

const sampleDestinations = Object.freeze({
  NL: ["Teststraat", "1234 AB", "Utrecht", "+31 6 12345678"],
  BE: ["Teststraat", "1000", "Brussel", "+32 470 123456"],
  DE: ["Teststraße", "10115", "Berlin", "+49 30 1234567"],
  FR: ["rue Test", "75001", "Paris", "+33 1 23 45 67 89"],
});
function privateCheckout(input) {
  const country = input?.country;
  const email = input?.email;
  if (
    !Object.hasOwn(sampleDestinations, country) ||
    !["alex@example.test", "buyer@example.test"].includes(email)
  )
    throw new CommerceError("SYNTHETIC_CHECKOUT_REQUIRED", 422);
  const [street, postalCode, city, phone] = sampleDestinations[country];
  return {
    firstName: "Alex",
    lastName: "Test",
    houseNumber: "12",
    addition: "",
    email,
    country,
    street,
    postalCode,
    city,
    phone,
  };
}

const digestAuthorization = (value) =>
  createHash("sha256").update(value).digest();

export function createPrivateSyntheticHandler({
  store,
  provider,
  origin,
  gate,
}) {
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    url.protocol !== "https:" ||
    url.port ||
    !url.hostname.endsWith(".onrender.com") ||
    !/^[a-f0-9]{64}$/.test(gate ?? "") ||
    !(provider instanceof SimulatedPaymentProvider) ||
    !provider.durableIdempotency ||
    store.checkoutPolicy !== "combined" ||
    !(store.testFees instanceof Map)
  )
    throw Error("Explicit private synthetic preview configuration required");
  const expected = digestAuthorization(
    "Basic " + Buffer.from("preview:" + gate).toString("base64"),
  );
  const privateAccess = (request) =>
    new URL(request.url).origin === origin &&
    timingSafeEqual(
      expected,
      digestAuthorization(request.headers.get("authorization") ?? ""),
    );
  return commerceHandler(
    {
      store,
      origin,
      // Synthetic gated catalogue uses the same curated surfaces as the
      // offline Team Lab. The default HTTPS handler does not opt in.
      collections: true,
      payments: { provider, enableTestCapture: true },
    },
    privateAccess,
  );
}

export function createCommerceHandler(options) {
  return commerceHandler(options, null);
}

/** `payments` is optional: { provider } implementing the Payment Provider Port. */
function commerceHandler(
  {
    store,
    origin,
    payments = null,
    testDay = null,
    testShortfall = null,
    testMerchants = null,
    testOverdue = false,
    testYear = null,
    testCatalog = null,
    collections = false,
  },
  privateAccess,
) {
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["127.0.0.1", "localhost"].includes(url.hostname)
      ))
  )
    throw Error("Explicit HTTPS or loopback origin required");
  const catalog = publicCatalog(store, collections);
  const secure = url.protocol === "https:";
  const matching = !secure && testCatalog?.scope === "test-receipts-v1";
  const localBank =
    !secure &&
    payments?.enableTestCapture === true &&
    payments.provider?.simulated === true &&
    payments.provider?.name === "simulated";
  const merchantDesk =
    localBank && testMerchants?.scope === "test-merchant-desk-v1";
  const carrier =
    merchantDesk && testMerchants.carrier?.scope === "test-carrier-v1"
      ? testMerchants.carrier
      : null;
  const annual = !secure && testYear?.scope === "isolated-year-check-v1";
  const late = localBank && testOverdue === true;
  const daily = localBank && testDay?.scope === "isolated-day-check-v1";
  const funded =
    localBank && testShortfall?.scope === "isolated-refund-balance-v1";
  const cookieName = secure ? "__Host-borvat-test" : "borvat-test";
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    vary: "Cookie",
  };
  const response = (body, status = 200, cookie) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...headers,
        ...(cookie
          ? {
              "set-cookie": `${cookieName}=${cookie}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${cookie === "deleted" ? 0 : 2592000}${secure ? "; Secure" : ""}`,
            }
          : {}),
      },
    });
  const sessionReply = (
    request,
    principal,
    token,
    issue = false,
    status = 200,
  ) => {
    const result = response(principal, status, issue ? token : undefined);
    // Connected support outside the six-shop lab also opts in. Existing
    // non-UI clients do not need an extra cookie or an extra request.
    const bind =
      (merchantDesk && principal.role !== "guest") ||
      request.headers.get("x-borvat-test-bind") === "workspace";
    const view = bind && workspaceLabel(token, principal);
    if (view) result.headers.set(workspaceField, view);
    return result;
  };
  return async (request) => {
    const path = new URL(request.url).pathname;
    if (!path.startsWith("/api/commerce/")) return null;
    if (privateAccess && !privateAccess(request)) {
      const denied = response({ error: "PRIVATE_PREVIEW_REQUIRED" }, 401);
      denied.headers.set(
        "www-authenticate",
        'Basic realm="BORVAT synthetic preview"',
      );
      return denied;
    }
    const token = (request.headers.get("cookie") ?? "")
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(cookieName + "="))
      ?.slice(cookieName.length + 1);
    try {
      if (path === "/api/commerce/test-carrier") {
        if (!carrier || new URL(request.url).origin !== origin)
          throw new CommerceError("NOT_FOUND", 404);
        if (request.method !== "POST")
          throw new CommerceError("METHOD_NOT_ALLOWED", 405);
        if (
          ["origin", "cookie", "sec-fetch-site", "content-encoding"].some((h) =>
            request.headers.has(h),
          ) ||
          request.headers.get("content-type") !== "application/json" ||
          new URL(request.url).search
        )
          throw new CommerceError("CARRIER_TRANSPORT_DENIED", 403);
        const bytes = await readLimited(request, 512);
        return response(
          carrier.receive(
            bytes,
            request.headers.get("x-borvat-test-signature"),
          ),
        );
      }
      // Provider webhook: authenticated by signature over the raw body, never by cookie or Origin.
      if (path === "/api/commerce/payments/webhook") {
        if (request.method !== "POST")
          throw new CommerceError("METHOD_NOT_ALLOWED", 405);
        if (!payments?.provider)
          throw new CommerceError("PAYMENT_PROVIDER_NOT_CONFIGURED", 503);
        const raw = (await readLimited(request)).toString("utf8");
        return response(
          store.applyProviderWebhook(payments.provider, raw, request.headers),
        );
      }
      // No CORS and no proxy/Host-derived authority. Even the loopback harness uses this exact origin.
      if (
        request.method !== "GET" &&
        (request.headers.get("origin") !== origin ||
          request.headers.get("content-type")?.split(";")[0] !==
            "application/json")
      )
        throw new CommerceError("ORIGIN_OR_CONTENT_TYPE_DENIED", 403);
      if (
        request.method === "GET" &&
        request.headers.get("sec-fetch-site") === "cross-site"
      )
        throw new CommerceError("CROSS_SITE_DENIED", 403);
      let body = {};
      if (request.method === "POST") {
        if (Number(request.headers.get("content-length")) > 16384)
          throw new CommerceError("BODY_TOO_LARGE", 413);
        const reader = request.body?.getReader();
        let length = 0,
          chunks = [];
        if (reader)
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            length += value.length;
            if (length > 16384) {
              await reader.cancel();
              throw new CommerceError("BODY_TOO_LARGE", 413);
            }
            chunks.push(value);
          }
        try {
          body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (!body || typeof body !== "object" || Array.isArray(body))
            throw Error();
        } catch {
          throw new CommerceError("INVALID_JSON");
        }
      }
      const expected = request.headers.get(workspaceField);
      if (
        expected !== null &&
        expected !== workspaceLabel(token, store.identity(token))
      )
        throw new CommerceError("STALE_TEST_WORKSPACE", 409);
      if (path === "/api/commerce/session" && request.method === "POST") {
        const current = store.identity(token);
        if (current) return sessionReply(request, current, token);
        const session = store.createSession();
        return sessionReply(
          request,
          session.principal,
          session.token,
          true,
          201,
        );
      }
      if (path === "/api/commerce/session" && request.method === "GET")
        return sessionReply(request, store.require(token), token);
      if (path === "/api/commerce/login" && request.method === "POST") {
        // Rate key combines the actual trusted transport peer (attached by the local Node server), never X-Forwarded-For.
        const session = store.login(
          body.email,
          body.password,
          token,
          "shared-origin",
        );
        return sessionReply(request, session.principal, session.token, true);
      }
      if (path === "/api/commerce/logout" && request.method === "POST") {
        store.logout(token);
        return response({ loggedOut: true }, 200, "deleted");
      }
      if (path === "/api/commerce/answers" && request.method === "GET") {
        if (new URL(request.url).search)
          throw new CommerceError("INVALID_ORDER_FILTER", 422);
        return response(buyerAnswers(store, token));
      }
      if (path === "/api/commerce/questions") {
        if (request.method === "GET")
          return response(readQuestions(store, token, request.url));
        if (request.method === "POST" && !new URL(request.url).search)
          return response(postQuestion(store, token, body));
        throw new CommerceError("METHOD_NOT_ALLOWED", 405);
      }
      if (path === "/api/commerce/merchant-support") {
        if (request.method === "GET")
          return response(readMerchantSupport(store, token, request.url));
        if (request.method === "POST" && !new URL(request.url).search)
          return response(postMerchantSupport(store, token, body));
        throw new CommerceError("METHOD_NOT_ALLOWED", 405);
      }
      if (path === "/api/commerce/catalog" && request.method === "GET") {
        const grouped =
          new URL(request.url).searchParams.get("view") === "grouped";
        // Compress only the public catalog when the client explicitly accepts gzip.
        const gzip = (request.headers.get("accept-encoding") ?? "")
          .split(",")
          .some((s) => s.trim().toLowerCase() === "gzip");
        const { bytes, compressed } = await catalog(grouped, gzip);
        return new Response(bytes, {
          status: 200,
          headers: {
            ...headers,
            vary: "Cookie, Accept-Encoding",
            ...(compressed ? { "content-encoding": "gzip" } : {}),
          },
        });
      }
      if (
        annual &&
        path === "/api/commerce/year-check" &&
        request.method === "POST"
      )
        return response(testYear.read(token, body));
      if (
        merchantDesk &&
        path === "/api/commerce/merchant-desk" &&
        request.method === "GET"
      ) {
        if (new URL(request.url).search)
          throw new CommerceError("INVALID_SCOPE", 422);
        return response(testMerchants.read(token));
      }
      if (
        merchantDesk &&
        path === "/api/commerce/merchant-stock" &&
        request.method === "GET"
      ) {
        if (new URL(request.url).search)
          throw new CommerceError("INVALID_SCOPE", 422);
        return response(await testMerchants.stock(token));
      }
      if (
        merchantDesk &&
        store.testInvoicing?.scope === "isolated-invoice-route-v1" &&
        path === "/api/commerce/merchant-invoicing"
      ) {
        if (new URL(request.url).search)
          throw new CommerceError("INVALID_SCOPE", 422);
        if (request.method === "POST")
          return response(store.testInvoicing.configure(token, body));
        if (request.method === "GET")
          return response(store.testInvoicing.overview(token));
      }
      if (
        merchantDesk &&
        store.testInvoicing?.scope === "isolated-invoice-route-v1" &&
        path === "/api/commerce/merchant-invoice-pages" &&
        request.method === "POST"
      ) {
        if (new URL(request.url).search)
          throw new CommerceError("INVALID_SCOPE", 422);
        return response(store.testInvoicing.page(token, body));
      }
      if (path === "/api/commerce/seller-report" && request.method === "GET")
        return response(sellerReport(store, token, request.url));
      // Expose only the read-only projection in the protected rehearsal.
      // The loopback desk's carrier, payment and transfer tools stay closed.
      if (privateAccess && path === "/api/commerce/seller-weekly-preview") {
        if (request.method !== "GET")
          throw new CommerceError("METHOD_NOT_ALLOWED", 405);
        if (new URL(request.url).search)
          throw new CommerceError("INVALID_SCOPE", 422);
        const { summary } = sellerOverview(store, token);
        return response(summary);
      }
      if (path === "/api/commerce/delivery-rates" && request.method === "GET")
        return response(operatorRates(store, token));
      if (path === "/api/commerce/delivery-rates" && request.method === "POST")
        return response(reviewRate(store, token, body));
      if (path === "/api/commerce/checkout-result" && request.method === "POST")
        return response(store.checkoutResult(token, body.idempotencyKey));
      if (path === "/api/commerce/quote" && request.method === "POST")
        return response(await store.quote(token, body), 201);
      if (path === "/api/commerce/orders" && request.method === "POST") {
        const saved = store.place(
          token,
          privateAccess
            ? { ...body, checkout: privateCheckout(body.checkout) }
            : body,
        );
        return response(await store.reserveOrder(token, saved.id), 201);
      }
      if (path === "/api/commerce/buyer-recalls" && request.method === "GET")
        return response(buyerRecallSummary(store, token));
      if (path === "/api/commerce/orders" && request.method === "GET")
        return response(orderWindow(store, token, orderQuery(request.url)));
      // Only a loopback test service can surface or reconcile local test commands.
      const simulator =
        !secure && payments?.enableTestCapture ? payments.provider : undefined;
      const reviewPage = () =>
        Number(new URL(request.url).searchParams.get("commandPage") ?? 1);
      if (funded && path === "/api/commerce/admin/test-balance") {
        if (request.method === "GET")
          return response(testShortfall.read(token));
        if (request.method === "POST")
          return response(testShortfall.apply(token, body));
      }
      if (daily && path === "/api/commerce/admin/day-check") {
        if (request.method === "GET") return response(testDay.read(token));
        if (request.method === "POST")
          return response(testDay.apply(token, body));
      }
      if (!secure && path === "/api/commerce/admin/command-review") {
        if (request.method === "GET")
          return response(commandReview(store, token, reviewPage(), simulator));
        if (request.method === "POST")
          return response(await checkCommand(store, token, body, simulator));
      }
      if (
        late &&
        path === "/api/commerce/admin/expired-refund" &&
        request.method === "POST"
      )
        return response(await settleExpired(store, token, simulator, body));
      if (path === "/api/commerce/admin" && request.method === "GET") {
        const report = store.admin(
          token,
          Number(new URL(request.url).searchParams.get("reviewPage") ?? 1),
          Number(new URL(request.url).searchParams.get("feedbackPage") ?? 1),
          orderQuery(request.url),
        );
        return response({
          ...report,
          ...(late && {
            lateCases: lateCases(store, token, report.paymentExceptions),
          }),
          providerConfigured: Boolean(payments?.provider),
          ...(funded && { testBalance: testShortfall.summary(token) }),
          ...(daily && { dayCheck: testDay.summary(token) }),
          ...(merchantDesk && {
            testMerchantReview: testMerchants.summary(token),
            ...(carrier && { testReceiptReviews: carrier.pending(token) }),
          }),
          ...(!secure && {
            commands: commandReview(store, token, reviewPage(), simulator),
          }),
        });
      }
      if (
        carrier &&
        path === "/api/commerce/admin/test-receipt-review" &&
        request.method === "POST"
      )
        return response(carrier.decide(token, body));
      if (
        path === "/api/commerce/admin/payment-review" &&
        request.method === "POST"
      )
        return response(
          await reviewPayment(store, token, body, payments?.provider),
        );
      if (
        path === "/api/commerce/admin/expire-reservations" &&
        request.method === "POST"
      )
        return response(await store.expireUnpaid(token));
      if (
        path === "/api/commerce/admin/reconcile-payments" &&
        request.method === "POST"
      ) {
        if (!payments?.provider)
          throw new CommerceError("PAYMENT_PROVIDER_NOT_CONFIGURED", 503);
        const report = await store.reconcilePayments(
          token,
          payments.provider,
          body,
        );
        report.releaseErrors = [];
        for (const orderId of report.release) {
          try {
            await store.cancelUnpaid(
              token,
              orderId,
              "payment-reconciled-failed",
            );
          } catch (e) {
            report.releaseErrors.push({
              orderId,
              code:
                e instanceof CommerceError ? e.message : "SERVICE_UNAVAILABLE",
            });
          }
        }
        return response(report);
      }
      if (path === "/api/commerce/admin/feedback" && request.method === "POST")
        return response(decideReview(store, token, body));
      if (path === "/api/commerce/admin/recalls" && request.method === "POST")
        return response(recallProduct(store, token, body));
      if (path === "/api/commerce/admin/sellers" && request.method === "POST")
        return response(store.approve(token, body.seller, body.state));
      if (path === "/api/commerce/admin/users" && request.method === "POST") {
        store.setUserEnabled(token, body.user, body.enabled);
        return response({ saved: true });
      }
      if (path === "/api/commerce/offers" && request.method === "GET")
        return response({
          offers: store.operatorOffers(token),
          ...(privateAccess && store.identity(token)?.role === "seller" &&
            { weeklyPreview: true }),
          ...(merchantDesk &&
            testMerchants.enabled(token) && { merchantDesk: true }),
          priceSheets: priceSheets(store, token),
          ...(matching && { matches: testCatalog.list(token) }),
          ...(annual && { annual: testYear.list(token) }),
          applications: applications(store, token),
        });
      if (
        path === "/api/commerce/applications/submit" &&
        request.method === "POST"
      )
        return response(changeApplication(store, token, body));
      if (
        path === "/api/commerce/applications/review" &&
        request.method === "POST"
      )
        return response(changeApplication(store, token, body, true));
      if (path === "/api/commerce/offers/submit" && request.method === "POST")
        return response(store.submitOffer(token, body.offerId, body.version));
      if (path === "/api/commerce/offers/review" && request.method === "POST")
        return response(
          store.reviewOffer(token, body.offerId, body.version, body.decision),
        );
      if (
        matching &&
        path === "/api/commerce/offers/match" &&
        request.method === "POST"
      )
        return response(testCatalog.change(token, body));
      if (path === "/api/commerce/offers/prices" && request.method === "POST")
        return response(changePrices(store, token, body));
      if (path === "/api/commerce/offers/price" && request.method === "POST")
        return response(
          store.setPrice(token, body.offerId, body.price, body.version),
        );
      const match = path.match(
        /^\/api\/commerce\/orders\/([A-Za-z0-9._:-]+)(?:\/(action|payment-simulator|refund-credit|test-shipment|test-return-scan|cancel|pay|return-notice|return-seen|withdraw|withdrawal-receipt|withdrawal-seen|recall-seen|feedback|support))?$/,
      );
      if (match && request.method === "GET" && !match[2])
        return response(store.order(token, match[1]));
      if (
        secure &&
        match?.[2] === "action" &&
        (body?.payload?.parcels !== undefined ||
          body?.payload?.parcel !== undefined)
      )
        throw new CommerceError("NOT_FOUND", 404);
      if (match && request.method === "POST" && match[2] === "action")
        return response(
          await store.executePortion(
            token,
            match[1],
            body.sellerId,
            body.action,
            body.payload,
            body.key,
            body.round,
          ),
        );
      if (
        merchantDesk &&
        store.testReturnScans?.scope === "isolated-return-scan-v1" &&
        match &&
        request.method === "POST" &&
        match[2] === "test-return-scan"
      ) {
        return response(store.testReturnScans.scan(token, match[1], body));
      }
      if (match && request.method === "POST" && match[2] === "test-shipment") {
        if (secure) throw new CommerceError("NOT_FOUND", 404);
        return response(simulateParcel(store, token, match[1], body));
      }
      // Allow the existing notice UI in the gated rehearsal only when its
      // receipt is captured locally, never through an outbound mail provider.
      if (
        (!secure || (privateAccess && store.testMailbox?.capture === "local-only")) &&
        match &&
        request.method === "POST" &&
        ["withdraw", "withdrawal-receipt", "withdrawal-seen"].includes(match[2])
      ) {
        const fn =
          match[2] === "withdraw"
            ? withdraw
            : match[2] === "withdrawal-receipt"
              ? captureNotice
              : seeWithdrawal;
        return response(fn(store, token, match[1], body));
      }
      if (match && request.method === "POST" && match[2] === "return-notice")
        return response(
          store.requestReturn(
            token,
            match[1],
            body.offerId,
            body.units,
            body.round,
          ),
        );
      if (match && request.method === "POST" && match[2] === "support")
        return response(updateCase(store, token, match[1], body));
      if (match && request.method === "POST" && match[2] === "feedback")
        return response(writeReview(store, token, match[1], body));
      if (match && request.method === "POST" && match[2] === "recall-seen")
        return response(
          acknowledgeRecall(store, token, match[1], body.productId),
        );
      if (match && request.method === "POST" && match[2] === "return-seen")
        return response(
          store.seeReturn(token, match[1], body.sellerId, body.round),
        );
      if (match && request.method === "POST" && match[2] === "refund-credit") {
        if ((secure && !privateAccess) || !payments?.enableTestCapture)
          throw new CommerceError("PAYMENT_PROVIDER_NOT_CONFIGURED", 503);
        return response(
          await refundCredit(store, token, match[1], body, payments.provider),
        );
      }
      if (match && request.method === "POST" && match[2] === "pay") {
        if (!payments?.provider)
          throw new CommerceError("PAYMENT_PROVIDER_NOT_CONFIGURED", 503);
        return response(
          await store.startPayment(token, match[1], payments.provider),
        );
      }
      if (match && request.method === "POST" && match[2] === "cancel")
        return response(await store.cancelUnpaid(token, match[1], body.reason));
      if (
        match &&
        request.method === "POST" &&
        match[2] === "payment-simulator"
      ) {
        if (payments?.provider) {
          if (
            (!secure || privateAccess) &&
            payments.enableTestCapture &&
            body.status === "succeeded"
          )
            return response(
              await testCapture(store, token, match[1], payments.provider),
            );
          throw new CommerceError("PAYMENT_RECONCILIATION_REQUIRED", 409);
        }
        const saved = store.simulatePayment(token, match[1], body);
        return response(
          ["failed", "cancelled"].includes(saved.payment.status)
            ? await store.cancelUnpaid(
                token,
                match[1],
                "simulated-payment-" + saved.payment.status,
              )
            : saved,
        );
      }
      return response({ error: "NOT_FOUND" }, 404);
    } catch (e) {
      // No SQL, tokens, upstream tracebacks, passwords or PII in browser responses.
      return response(
        {
          error: e instanceof CommerceError ? e.message : "SERVICE_UNAVAILABLE",
        },
        e instanceof CommerceError ? e.status : 503,
      );
    }
  };
}
