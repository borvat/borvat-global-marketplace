import { template as orderProcessing } from "./order-processing";
import { template as orderShipped } from "./order-shipped";
import { template as orderDelivered } from "./order-delivered";
import type { TemplateEntry } from "./order-template";
export type { TemplateEntry } from "./order-template";
export type { OrderEmailData } from "./order-copy";

export const TEMPLATES: Readonly<Record<string, TemplateEntry>> = Object.freeze({
  "order-processing": orderProcessing,
  "order-shipped": orderShipped,
  "order-delivered": orderDelivered,
});
