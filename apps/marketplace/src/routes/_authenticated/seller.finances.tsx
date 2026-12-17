import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  ManagerShell,
  DataTable,
  Row,
  Cell,
  StatusBadge,
  Tabs,
  Toolbar,
  SearchInput,
} from "@/components/demo/shell";
import { SELLER_NAV, toneForStatus } from "@/components/demo/shell-data";
import { demoActiveStoreId, storeById } from "@/demo/companies";
import { demoInvoices } from "@/demo/ops";
import { PayoutPractice } from "@/components/commercial/operations/merchant/example/practice";
import { ShopLanguageContext } from "@/components/commercial/shop/i18n";
import { formatEur } from "@/lib/format";
import { ProfitabilityDashboard } from "@/components/profitability/profitability-dashboard";

export const Route = createFileRoute("/_authenticated/seller/finances")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Finances — Borvat Seller Manager" },
      {
        name: "description",
        content: "Billing periods, payouts, commission and invoice history for your Borvat shop.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Finances — Borvat Seller Manager" },
      { property: "og:description", content: "Payouts, commission and invoices." },
    ],
  }),
  component: SellerFinances,
});

function SellerFinances() {
  const store = storeById(demoActiveStoreId)!;
  const [tab, setTab] = useState("calculation");
  const [q, setQ] = useState("");
  const rows = demoInvoices
    .filter((i) => (tab === "all" ? true : i.type === tab))
    .filter((i) => (q ? (i.period + i.type).toLowerCase().includes(q.toLowerCase()) : true));

  return (
    <ManagerShell
      workspace="seller"
      navTitle="Seller Manager"
      shopName={store.name}
      nav={SELLER_NAV}
      title="Finances"
      subtitle="Demo only · Estimate by customer receipt or browse separate historical document examples."
      tabs={
        <Tabs
          tabs={[
            { id: "calculation", label: "Payout calculator" },
            { id: "profitability", label: "Profitability" },
            { id: "all", label: "Sample documents", count: demoInvoices.length },
            { id: "payout", label: "Payouts" },
            { id: "commission", label: "Commission" },
            { id: "advertising", label: "Advertising" },
            { id: "correction", label: "Corrections" },
          ]}
          active={tab}
          onChange={setTab}
        />
      }
    >
      {tab === "profitability" ? (
        <ProfitabilityDashboard />
      ) : tab === "calculation" ? (
        <ShopLanguageContext.Provider value="en">
          <div className="bv" lang="en">
            <PayoutPractice />
          </div>
        </ShopLanguageContext.Provider>
      ) : (
        <div>
          <Toolbar>
            <SearchInput value={q} onChange={setQ} placeholder="Search period or type…" />
            <span className="ml-auto text-[12px] text-muted-foreground">
              Historical examples · separate from the calculator
            </span>
          </Toolbar>
          <DataTable columns={["Issued", "Period", "Type", "Amount", "Status"]} minWidth={720}>
            {rows.map((i) => (
              <Row key={i.id}>
                <Cell className="text-[12px]">{i.issuedAt}</Cell>
                <Cell>{i.period}</Cell>
                <Cell className="capitalize">{i.type}</Cell>
                <Cell className={`tabular-nums ${i.amountCents < 0 ? "text-red-700" : ""}`}>
                  {formatEur(i.amountCents)}
                </Cell>
                <Cell>
                  <StatusBadge tone={toneForStatus(i.status)}>{i.status}</StatusBadge>
                </Cell>
              </Row>
            ))}
          </DataTable>
        </div>
      )}
    </ManagerShell>
  );
}
