/** Render only. No transport, delivery call, real customer or remote logo. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { render } from "@react-email/render";
import { TEMPLATES, type OrderEmailData } from "../src/lib/email-templates/registry";
import { LANGUAGES } from "../../../packages/markets/index.mjs";
import { SignupEmail } from "../src/lib/email-templates/signup";
import { MagicLinkEmail } from "../src/lib/email-templates/magic-link";
import { EmailChangeEmail } from "../src/lib/email-templates/email-change";
import { RecoveryEmail } from "../src/lib/email-templates/recovery";
import { InviteEmail } from "../src/lib/email-templates/invite";
import { ReauthenticationEmail } from "../src/lib/email-templates/reauthentication";

const siteUrl = "https://example.test/";
const post = "https://post.example.test/track/ONLY-ON-SHIPPING";
const sample: OrderEmailData = {
  siteUrl,
  orderNumber: "ORD-TEST-19",
  customerName: "Coco & Sam",
  items: [
    { title: "Radio", quantity: 2 },
    { title: "Lamp", quantity: 1 },
  ],
  orderTotal: "€ 83,50",
  trackingCode: "ONLY-ON-SHIPPING",
  trackingCarrier: "Test",
  trackingUrl: post,
};
const expected = {
  nl: ["bestelling klaar", "onderweg", "bezorgd", "Totaal voor deze artikelen"],
  de: ["vorbereitet", "unterwegs", "zugestellt", "Summe dieser Artikel"],
  fr: ["en préparation", "en route", "livré", "Total de ces articles"],
  en: ["preparing", "on its way", "delivered", "Total for these items"],
  ar: ["قيد التجهيز", "في الطريق", "تسليم", "مجموع هذه المنتجات"],
};
for (const language of LANGUAGES) {
  for (const [index, status] of ["processing", "shipped", "delivered"].entries()) {
    test(
      "order email " + language + " " + status + " renders both parts and scopes tracking",
      async () => {
        const entry = TEMPLATES["order-" + status];
        const data = { ...sample, language };
        const subject = typeof entry.subject === "function" ? entry.subject(data) : entry.subject;
        const element = createElement(entry.component, data);
        const html = await render(element);
        const text = await render(element, { plainText: true });
        assert.ok(
          subject.includes(sample.orderNumber) && subject.includes(expected[language][index]),
          subject,
        );
        assert.ok(
          html.includes('lang="' + language + '"') &&
            html.includes('dir="' + (language === "ar" ? "rtl" : "ltr") + '"'),
        );
        assert.ok(html.includes('href="' + siteUrl + 'orders"'));
        assert.ok(html.includes("Coco &amp; Sam"));
        assert.doesNotMatch(html, /<img|__l5e|\.lovableproject|undefined|NaN|bol\.com/i);
        for (const content of [html, text]) {
          assert.ok(content.includes(expected[language][3]), expected[language][3]);
          for (const target of [sample.orderNumber, "Radio", "Lamp", "83,50", "Borvat"])
            assert.ok(content.includes(target), target);
          assert.equal(content.includes("ONLY-ON-SHIPPING"), status === "shipped");
          assert.equal(content.includes(post), status === "shipped");
        }
      },
    );
  }
}
test("a missing or unusable carrier URL keeps the reference readable and Dutch is the default", async () => {
  for (const trackingUrl of ["", undefined, "not a URL", "http://post.example.test/track"]) {
    const html = await render(
      createElement(TEMPLATES["order-shipped"].component, { ...sample, trackingUrl }),
    );
    assert.match(html, /lang="nl"/);
    assert.ok(html.includes(sample.trackingCode!));
    assert.doesNotMatch(html, /Volg je pakket|post\.example/);
  }
});
test("all six account templates render a Borvat heading without a remote image dependency", async () => {
  const props = {
    siteName: "Borvat",
    siteUrl,
    confirmationUrl: siteUrl + "example",
    recipient: "buyer@example.test",
    oldEmail: "before@example.test",
    newEmail: "after@example.test",
    email: "buyer@example.test",
    token: "123456",
  };
  for (const template of [
    SignupEmail,
    MagicLinkEmail,
    EmailChangeEmail,
    RecoveryEmail,
    InviteEmail,
    ReauthenticationEmail,
  ]) {
    const el = createElement<typeof props>(template, props);
    const html = await render(el);
    const text = await render(el, { plainText: true });
    assert.match(html, /lang="nl"/);
    assert.match(html, /Borvat/);
    assert.doesNotMatch(html, /<img|__l5e|bol\.com|undefined|Borvat®/i);
    assert.match(text, /Borvat/i);
    assert.ok(
      template === ReauthenticationEmail
        ? text.includes(props.token)
        : html.includes(props.confirmationUrl),
    );
  }
});

test("A seller's own tracking site and contact text never cross a shipment notice, even as plain text", async () => {
  for (const language of LANGUAGES) {
    const bad = "https://seller.example.test/contact/claim?to=buyer";
    const note = createElement(TEMPLATES["order-shipped"].component, {
      ...sample,
      siteUrl: "https://shop.example.test",
      language,
      trackingUrl: bad,
      trackingCarrier: "DHL",
      trackingCode: "JD0123456789012345",
    });
    for (const text of [await render(note), await render(note, { plainText: true })]) {
      assert.ok(!text.includes("seller.example.test"));
      assert.ok(text.includes("JD0123456789012345"));
      assert.match(text, /https:\/\/www\.dhl\.com\//);
      assert.doesNotMatch(text, /https:\/\/www\.dhl\.com\/\S*JD0123/);
    }
    const unsafe = createElement(TEMPLATES["order-shipped"].component, {
      ...sample,
      language,
      trackingCarrier: "Contact via partner@example.test",
      trackingCode: "0619273648",
      trackingUrl: bad,
    });
    for (const text of [await render(unsafe), await render(unsafe, { plainText: true })]) {
      assert.doesNotMatch(text, /seller\.example|partner@|0619273648/);
    }
  }
});

test("Even a preview link must be the exact first-party tracking reference, not a supplied destination", async () => {
  for (const trackingUrl of [
    "https://post.example.test/contact/ONLY-ON-SHIPPING",
    "https://post.example.test/track/ONLY-ON-SHIPPING?source=other",
    "https://post.example.test/track/OTHER-CODE",
    "https://post.example.test:8443/track/ONLY-ON-SHIPPING",
  ]) {
    const text = await render(
      createElement(TEMPLATES["order-shipped"].component, { ...sample, trackingUrl }),
    );
    assert.ok(text.includes(sample.trackingCode!));
    assert.ok(!text.includes("post.example.test"));
  }
});

import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import { publicTracking } from "../src/lib/carrier-tracking";
import {
  changeShopItem,
  readOwnOrders,
  readShopItems,
  statusFields,
  statusUpdate,
  type StatusInput,
} from "../src/lib/order-privacy";

const itemId = "9ac51059-c6db-4617-8747-7e9524f13ef6";
const newStatus: StatusInput = {
  itemId,
  status: "shipped",
  tracking: { carrier: "DHL", code: "JD0123456789012345" },
};

test("Only a structured parcel update is allowed. No direct links and no extra identities are accepted", () => {
  assert.deepEqual(statusFields(statusUpdate(newStatus)), {
    status: "shipped",
    tracking_carrier: "DHL",
    tracking_code: "JD0123456789012345",
    tracking_url: null,
  });
  assert.deepEqual(statusFields(statusUpdate({ itemId, status: "processing" })), {
    status: "processing",
  });
  for (const entry of [
    { ...newStatus, tracking: { ...newStatus.tracking, url: "https://shop.example.test/" } },
    { ...newStatus, tracking: { carrier: "partner.test", code: "TEST-1292" } },
    { ...newStatus, tracking: { carrier: "DPD", code: "0619273648" } },
    { ...newStatus, tracking: { carrier: "DHL", code: "Mijn mailadres" } },
    { ...newStatus, tracking: { carrier: "GLS", code: "sales@shop.test" } },
    { ...newStatus, tracking: { carrier: "UPS", code: "shop.example.test" } },
    { ...newStatus, tracking: { carrier: "UPS", code: "TEST\u200d1234" } },
    { ...newStatus, tracking: { carrier: "UPS", code: "\u202eTEST-499" } },
    { ...newStatus, status: "delivered" },
    { ...newStatus, status: "paid" },
    { ...newStatus, itemId: "other" },
    { ...newStatus, owner: "other" },
    { ...newStatus, recipient: "shop@example.test" },
  ])
    assert.throws(() => statusUpdate(entry as StatusInput), /Controleer de vervoerder/);
});
test("Carrier pages never embed a reference, postcode, or address. Unverified carriers keep a plain code", () => {
  for (const carrier of ["PostNL", "DHL", "DPD", "GLS", "bpost", "La Poste"]) {
    for (const language of LANGUAGES) {
      const first = publicTracking(carrier, "JD0123456789012345", language);
      const next = publicTracking(carrier, "ACME-23456", language);
      assert.equal(first.carrier, carrier);
      assert.equal(first.link, next.link);
      const url = new URL(first.link!);
      assert.equal(url.protocol, "https:");
      assert.equal(url.search, "");
      assert.ok(!url.href.includes(first.code!));
    }
  }
  assert.equal(publicTracking("UPS", "1Z78234TEST").link, null);
  assert.deepEqual(publicTracking("seller.test", "TEST-321"), {
    carrier: null,
    code: "TEST-321",
    link: null,
  });
  assert.equal(publicTracking("PostNL", "zoe@example.test").code, null);
  assert.equal(publicTracking("DHL", "06-1927-3648").link, null);
  assert.equal(publicTracking("DPD", "12345678901234").code, "12345678901234");
});

test("The user-scoped client builds narrow buyer, seller and update queries and filters surplus reply fields. Only local mock transport", async () => {
  const requests: { url: URL; method: string; body?: string }[] = [];
  const oldUrl = "https://partner.example.test/reply";
  const oldContact = "customer@private.example.test";
  const item = {
    id: itemId,
    order_id: "test-order",
    updated_at: "2026-12-01",
    tracking_carrier: "DHL",
    tracking_code: "JD00123456789",
    tracking_url: oldUrl,
    status: "shipped",
    title: "Testpakket",
    quantity: 1,
    price_cents: 200,
    seller_id: "ANOTHER-ID",
    shipping_address: { email: oldContact },
    email: oldContact,
    extra: { phone: "0619273648" },
  };
  const client = createClient<Database>("https://orders.example.test", "synthetic-only-fixture", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const address = new URL(String(url));
        assert.equal(address.hostname, "orders.example.test");
        requests.push({ url: address, method: init?.method ?? "GET", body: init?.body as string });
        const row = {
          id: item.order_id,
          total_cents: 200,
          created_at: item.updated_at,
          order_items: [item],
          email: oldContact,
        };
        return Response.json(
          init?.method === "PATCH" ? item : address.pathname.endsWith("/orders") ? [row] : [item],
        );
      },
    },
  });
  const principal = "da282d7d-5650-4b1f-a0de-80d99993a251";
  await assert.rejects(readOwnOrders(client, "  "), /Niet ingelogd/);
  await assert.rejects(readShopItems(client, ""), /Niet ingelogd/);
  await assert.rejects(
    changeShopItem(client, principal, {
      ...newStatus,
      tracking: { carrier: "DHL", code: "shop.example.test" },
    }),
    /Controleer de vervoerder/,
  );
  assert.equal(requests.length, 0);
  const own = await readOwnOrders(client, principal);
  const shop = await readShopItems(client, principal, "shipped");
  const changed = await changeShopItem(client, principal, newStatus);
  assert.equal(requests.length, 3);
  assert.deepEqual(
    requests.map((r) => r.method),
    ["GET", "GET", "PATCH"],
  );
  assert.equal(requests[0].url.searchParams.get("user_id"), "eq." + principal);
  assert.equal(requests[0].url.searchParams.get("buyer_id"), null);
  assert.equal(requests[1].url.searchParams.get("order"), "updated_at.desc");
  assert.equal(requests[1].url.searchParams.get("status"), "eq.shipped");
  for (const request of requests.slice(1))
    assert.equal(request.url.searchParams.get("seller_id"), "eq." + principal);
  assert.equal(requests[2].url.searchParams.get("id"), "eq." + itemId);
  assert.deepEqual(JSON.parse(requests[2].body!), statusFields(statusUpdate(newStatus)));
  for (const request of requests)
    assert.doesNotMatch(
      request.url.searchParams.get("select")!,
      /email|phone|tracking_url|shipping_address|\*/,
    );
  for (const result of [own, shop, changed]) {
    const serialized = JSON.stringify(result);
    assert.ok(serialized.includes(item.tracking_code));
    assert.ok(serialized.includes("https://www.dhl.com/"));
    for (const field of [
      oldContact,
      oldUrl,
      "ANOTHER-ID",
      "0619273648",
      "email",
      "phone",
      "shipping_address",
    ])
      assert.ok(!serialized.includes(field));
  }
});
