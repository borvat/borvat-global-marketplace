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
