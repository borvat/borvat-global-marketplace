import * as React from "react";
import { Button, Heading, Hr, Link, Section, Text } from "@react-email/components";
import { BrandedEmail } from "./_layout";
import { BRAND, emailStyles as s } from "./_brand";
import { ORDER_COPY, type NoticeStatus, type OrderEmailData } from "./order-copy";

function trackingLink(value?: string) {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
}

export function OrderNotice({
  status,
  siteUrl,
  orderNumber,
  customerName,
  items,
  orderTotal,
  trackingCarrier,
  trackingCode,
  trackingUrl,
  language = "nl",
}: OrderEmailData & { status: NoticeStatus }) {
  const copy = ORDER_COPY[language];
  const [title, detail] = copy[status];
  const link = status === "shipped" ? trackingLink(trackingUrl) : null;
  const tracking = [trackingCarrier, trackingCode].filter(Boolean).join(" · ");
  return (
    <BrandedEmail
      siteName="Borvat"
      siteUrl={siteUrl}
      language={language}
      previewText={title + " · " + orderNumber}
    >
      <Text style={{ ...s.small, margin: "0", color: BRAND.primary, fontWeight: "bold" }}>
        {copy.order} <bdi dir="ltr">{orderNumber}</bdi>
      </Text>
      <Heading as="h1" style={s.h1}>
        {title}
      </Heading>
      <Text style={s.text}>
        {copy.greeting} <bdi>{customerName}</bdi>
        {language === "ar" ? "،" : ","}
        <br />
        {detail}
      </Text>
      <Section style={{ borderRadius: "12px", padding: "16px", backgroundColor: "#f5f6fb" }}>
        {items.map((item, index) => (
          <Text key={index} style={{ ...s.text, margin: "0 0 6px" }}>
            <strong>{item.quantity} × </strong>
            <bdi>{item.title}</bdi>
          </Text>
        ))}
        <Hr style={{ borderColor: "#d8daea", margin: "12px 0" }} />
        <Text style={{ ...s.text, margin: 0 }}>
          {copy.itemTotal} ·{" "}
          <strong>
            <bdi dir="ltr">{orderTotal}</bdi>
          </strong>
        </Text>
      </Section>
      {status === "shipped" && (tracking || link) && (
        <>
          <Text style={{ ...s.text, margin: "20px 0 0" }}>
            {tracking && <bdi dir="ltr">{tracking}</bdi>}
            {tracking && link && <br />}
            {link && (
              <Link href={link} style={s.link}>
                {copy.track}
              </Link>
            )}
          </Text>
          <Text style={{ ...s.small, margin: "4px 0 0" }}>{copy.guidance}</Text>
        </>
      )}
      <Section style={{ marginTop: "24px" }}>
        <Button href={siteUrl.replace(/\/$/, "") + "/orders"} style={s.button}>
          {copy.open}
        </Button>
      </Section>
    </BrandedEmail>
  );
}
