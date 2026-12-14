import { createElement, type ComponentType } from "react";
import { OrderNotice } from "./order-notice";
import { ORDER_COPY, type NoticeStatus, type OrderEmailData } from "./order-copy";

export interface TemplateEntry {
  component: ComponentType<OrderEmailData>;
  subject: string | ((data: OrderEmailData) => string);
  displayName?: string;
  previewData?: OrderEmailData;
  /** A fixed address takes precedence over the caller. */
  to?: string;
}

export function orderTemplate(status: NoticeStatus) {
  const previewData: OrderEmailData = {
    siteUrl: "https://borvatshop.com",
    orderNumber: "ORD-2026-1234",
    customerName: "Sam",
    items: [{ title: "Slimme wifi-lamp", quantity: 2 }],
    orderTotal: "€ 49,98",
    ...(status === "shipped"
      ? {
          trackingCarrier: "Voorbeeldpost",
          trackingCode: "TEST-1234",
          trackingUrl: "https://example.test/parcel/TEST-1234",
        }
      : {}),
  };
  return {
    component: (data: OrderEmailData) => createElement(OrderNotice, { ...data, status }),
    subject: ({ orderNumber, language = "nl" }: OrderEmailData) =>
      `Borvat · ${orderNumber} · ${ORDER_COPY[language][status][0]}`,
    displayName: ORDER_COPY.nl[status][0],
    previewData,
  } satisfies TemplateEntry;
}
