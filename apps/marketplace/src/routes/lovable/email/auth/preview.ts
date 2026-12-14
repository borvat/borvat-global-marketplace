import * as React from "react";
import { render } from "@react-email/render";
import { createFileRoute } from "@tanstack/react-router";
import { SignupEmail } from "@/lib/email-templates/signup";
import { InviteEmail } from "@/lib/email-templates/invite";
import { MagicLinkEmail } from "@/lib/email-templates/magic-link";
import { RecoveryEmail } from "@/lib/email-templates/recovery";
import { EmailChangeEmail } from "@/lib/email-templates/email-change";
import { ReauthenticationEmail } from "@/lib/email-templates/reauthentication";

// Render synthetic data only. Give every component the props it uses, including
// the header link even for one-time-code messages.
const siteUrl = "https://092a5ea2-1dc1-4ffd-a4b4-efe2d3237298.lovableproject.com";
const email = "user@example.test";
const standard = { siteName: "Borvat", siteUrl, confirmationUrl: siteUrl };
const samples = new Map<string, () => React.ReactElement>([
  ["signup", () => React.createElement(SignupEmail, { ...standard, recipient: email })],
  ["invite", () => React.createElement(InviteEmail, standard)],
  ["magiclink", () => React.createElement(MagicLinkEmail, standard)],
  ["recovery", () => React.createElement(RecoveryEmail, standard)],
  [
    "email_change",
    () =>
      React.createElement(EmailChangeEmail, {
        ...standard,
        oldEmail: email,
        email,
        newEmail: email,
      }),
  ],
  [
    "reauthentication",
    () =>
      React.createElement(ReauthenticationEmail, {
        siteName: standard.siteName,
        siteUrl,
        token: "123456",
      }),
  ],
]);

export const Route = createFileRoute("/lovable/email/auth/preview")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = process.env.LOVABLE_API_KEY;

        if (!apiKey) {
          return Response.json({ error: "Server configuration error" }, { status: 500 });
        }

        // Verify the caller is authorized with LOVABLE_API_KEY
        const authHeader = request.headers.get("Authorization");
        if (!authHeader || authHeader !== `Bearer ${apiKey}`) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        let type: string;
        try {
          const body = await request.json();
          type = body.type;
        } catch {
          return Response.json({ error: "Invalid JSON in request body" }, { status: 400 });
        }

        const sample = samples.get(type);

        if (!sample) {
          return Response.json({ error: `Unknown email type: ${type}` }, { status: 400 });
        }

        const html = await render(sample());

        return new Response(html, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      },
    },
  },
});
