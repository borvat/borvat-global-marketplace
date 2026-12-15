import * as React from "react";
import { Body, Container, Head, Html, Link, Preview, Section, Text } from "@react-email/components";
import type { MarketLanguage } from "../../../../../packages/markets/index.mjs";
import { BRAND } from "./_brand";

interface Props {
  siteName: string;
  siteUrl: string;
  previewText: string;
  children: React.ReactNode;
  language?: MarketLanguage;
}

export const BrandedEmail = ({
  siteName,
  siteUrl,
  previewText,
  children,
  language = "nl",
}: Props) => (
  <Html lang={language} dir={language === "ar" ? "rtl" : "ltr"}>
    <Head />
    <Preview>{previewText}</Preview>
    <Body
      style={{
        backgroundColor: "#f5f6fb",
        margin: 0,
        fontFamily: "Arial, Helvetica, sans-serif",
        color: BRAND.ink,
      }}
    >
      <Container style={{ maxWidth: "560px", margin: "0 auto", padding: "18px 12px" }}>
        <Section
          style={{
            borderRadius: "16px 16px 0 0",
            backgroundColor: BRAND.primary,
            padding: "18px 24px",
          }}
        >
          <Link
            dir="ltr"
            href={siteUrl}
            style={{
              display: "inline-block",
              color: "#ffffff",
              fontSize: "30px",
              fontWeight: 900,
              letterSpacing: "-1.6px",
              textDecoration: "none",
              lineHeight: "1.15",
            }}
          >
            {siteName}
            <span
              aria-hidden="true"
              style={{ color: BRAND.accent, fontSize: "19px", verticalAlign: "top" }}
            >
              {" "}
              ✦
            </span>
          </Link>
        </Section>
        <Section
          style={{
            borderRadius: "0 0 16px 16px",
            backgroundColor: "#ffffff",
            padding: "22px 24px 28px",
            overflowWrap: "anywhere",
          }}
        >
          {children}
        </Section>
        <Text
          style={{
            fontSize: "13px",
            color: BRAND.secondary,
            textAlign: "center",
            margin: "18px 0",
          }}
        >
          © {new Date().getFullYear()} Borvat
        </Text>
      </Container>
    </Body>
  </Html>
);
