import type { DemoSnapshot } from "./demo-adapter";
import type { ServerOrder } from "./server-adapter";
export type OrderQuery = {
  number: string;
  queue: "all" | "support" | "returns" | "reply" | "delivery" | "withdrawals";
  page: number;
};
export type OrderPage = OrderQuery & {
  pages: number;
  total: number;
  withdrawals?: "history" | "inbox";
  replies?: {
    asOf: string;
    conversations: number;
    orders: number;
    overdue: number;
    soon: number;
    firstDue: string | null;
  };
};
export type OrderResponse = { orders: ServerOrder[]; orderPage: OrderPage };
export const initialOrders: OrderQuery = { number: "", queue: "all", page: 1 };
export function orderParams(q: OrderQuery) {
  return new URLSearchParams({
    orderPage: String(q.page),
    orderQueue: q.queue,
    orderNumber: q.number,
  }).toString();
}
export function localOrderPage(snapshot: DemoSnapshot, query: OrderQuery) {
  const attention = new Set(
    (snapshot.cases ?? []).filter((c) => c.state === "waitingBuyer").map((c) => c.orderId),
  );
  const conversations = new Set((snapshot.cases ?? []).map((c) => c.orderId));
  const rows = snapshot.orders
    .filter((order) => {
      if (query.number && !order.id.toUpperCase().includes(query.number.toUpperCase()))
        return false;
      switch (query.queue) {
        case "withdrawals":
        case "delivery":
          return false;
        case "support":
          return conversations.has(order.id);
        case "returns":
          return !!order.returnNotices?.length;
        case "reply":
          return attention.has(order.id);
        default:
          return true;
      }
    })
    .reverse();
  const pages = Math.max(1, Math.ceil(rows.length / 10)),
    page = Math.min(pages, query.page);
  return {
    orderPage: { ...query, page, pages, total: rows.length },
    orders: rows.slice((page - 1) * 10, page * 10),
    attention,
  };
}
