import { useState } from "react";
import type { BadgeTone, NavItem } from "./shell";
/**
 * BORVAT MANAGER VISUAL BASELINE V1 — single English label vocabulary.
 * Internal snake_case values stay as-is in data and code; only the rendered
 * label is humanised so no screen mixes raw keys with prose.
 */
const STATUS_LABELS: Record<string, string> = {
  new: "New",
  open: "Open",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  return: "Return",
  resolved: "Resolved",
  waiting_customer: "Waiting on customer",
  waiting_merchant: "Waiting on seller",
  waiting_borvat: "Waiting on Borvat",
  not_created: "Not created",
  created: "Created",
  handed_over: "Handed over",
  published: "Published",
  active: "Active",
  paused: "Paused",
  draft: "Draft",
  review: "In review",
  under_review: "Under review",
  pending: "Pending",
  submitted: "Submitted",
  offered: "Offered",
  awaiting_offer: "Awaiting offer",
  accepted: "Accepted",
  expired: "Expired",
  superseded: "Superseded",
  verified: "Verified",
  connected: "Connected",
  sandbox: "Sandbox",
  blocked: "Blocked",
  breached: "Breached",
  at_risk: "At risk",
  ok: "On target",
  low: "Low",
  normal: "Normal",
  high: "High",
  good_standing: "Good standing",
  winning: "Winning",
  paid: "Paid",
  unpaid: "Unpaid",
  shipping_issue: "Shipping issue",
  product_question: "Product question",
  quote_followup: "Quote follow-up",
  dispute: "Dispute",
  out_of_stock: "Out of stock",
  in_stock: "In stock",
  low_stock: "Low stock",
};

export function statusLabel(value: string): string {
  return STATUS_LABELS[value] ?? value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

export function toneForStatus(status: string): BadgeTone {
  if (
    [
      "published",
      "active",
      "verified",
      "accepted",
      "connected",
      "good_standing",
      "resolved",
      "winning",
      "delivered",
      "paid",
      "ok",
    ].includes(status)
  )
    return "good";
  if (
    [
      "review",
      "pending",
      "offered",
      "awaiting_offer",
      "submitted",
      "waiting_merchant",
      "waiting_customer",
      "sandbox",
      "paused",
      "under_review",
      "losing",
      "processing",
      "shipped",
      "at_risk",
    ].includes(status)
  )
    return "warn";
  if (
    [
      "expired",
      "action_required",
      "unpublished",
      "not_connected",
      "superseded",
      "cancelled",
      "breached",
      "failed",
    ].includes(status)
  )
    return "bad";
  if (["open", "draft", "new", "requested"].includes(status)) return "info";
  return "neutral";
}

export function useLocalToggle(initial = false) {
  return useState(initial);
}

/* ------------------------------------------------------------------ */
/* Navigation definitions                                              */
/* ------------------------------------------------------------------ */

export const SELLER_NAV: NavItem[] = [
  { to: "/seller/manager", label: "Dashboard" },
  {
    to: "/seller/catalog",
    label: "Products",
    children: [
      { to: "/seller/catalog", label: "My products" },
      { to: "/seller/products", label: "Live catalog (real data)" },
      { to: "/seller/inventory", label: "Inventory" },
    ],
  },
  {
    to: "/seller/order-desk",
    label: "Orders",
    children: [
      { to: "/seller/order-desk", label: "Order desk" },
      { to: "/seller/orders", label: "Live orders (real data)" },
      { to: "/seller/quotes", label: "Manual quotes" },
    ],
  },
  {
    to: "/seller/questions",
    label: "Customers",
    children: [
      { to: "/seller/questions", label: "Customer questions" },
      { to: "/seller/messages", label: "Messages with Borvat" },
      { to: "/seller/reviews", label: "Reviews" },
    ],
  },
  {
    to: "/seller/shipping",
    label: "Operations",
    children: [
      { to: "/seller/shipping", label: "Shipping & delivery" },
      { to: "/seller/inventory", label: "Inventory" },
      { to: "/seller/performance", label: "Service standards" },
    ],
  },
  {
    to: "/seller/promotions",
    label: "Growth",
    children: [
      { to: "/seller/promotions", label: "Promotions" },
      { to: "/seller/advertising", label: "Advertising" },
      { to: "/seller/suggestions", label: "Suggestions" },
    ],
  },
  { to: "/seller/finances", label: "Finance" },
  {
    to: "/seller/analysis",
    label: "Analytics",
    children: [
      { to: "/seller/analysis", label: "Sales analysis" },
      { to: "/seller/performance", label: "Performance" },
    ],
  },
  {
    to: "/seller/settings",
    label: "Settings",
    children: [
      { to: "/seller/onboarding", label: "Onboarding & verification" },
      { to: "/seller/settings", label: "Shop settings" },
      { to: "/seller/store", label: "Store profile" },
      { to: "/seller/stores", label: "All shops" },
    ],
  },
];

export const ADMIN_NAV: NavItem[] = [
  { to: "/admin/dashboard", label: "Dashboard" },
  {
    to: "/admin/companies",
    label: "Merchants",
    children: [
      { to: "/admin/companies", label: "Companies" },
      { to: "/admin/stores", label: "Stores" },
      { to: "/admin/seller-applications", label: "Seller applications" },
      { to: "/admin/users", label: "Users" },
    ],
  },
  {
    to: "/admin/products",
    label: "Catalog",
    children: [
      { to: "/admin/products", label: "Listings" },
      { to: "/admin/listings", label: "Draft listings" },
    ],
  },
  { to: "/admin/orders", label: "Orders" },
  { to: "/admin/shipping", label: "Shipping" },
  { to: "/admin/quotes", label: "Manual quotes" },
  { to: "/admin/support", label: "Support" },
  { to: "/admin/security", label: "Security" },
  { to: "/admin/channels", label: "Integrations" },
  { to: "/admin/audit", label: "Audit" },
  { to: "/admin/health", label: "Platform health" },
];

export const SUPPORT_NAV: NavItem[] = [
  { to: "/support/queue", label: "Case queue" },
  { to: "/support/inbox/customers", label: "Customer inbox" },
  { to: "/support/inbox/merchants", label: "Merchant inbox" },
  { to: "/support/cases/case_1001", label: "Case workspace" },
];
