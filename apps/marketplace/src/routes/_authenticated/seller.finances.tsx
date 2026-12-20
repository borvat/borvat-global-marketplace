import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import practiceCss from "../../practice.css?url";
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
    links: [{ rel: "stylesheet", href: practiceCss }],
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
      shopName={tab === "profitability" ? "Gekoppelde winkels" : store.name}
      nav={SELLER_NAV}
      title="Financiën"
      subtitle={
        tab === "profitability"
          ? "Boekingen per winkel en valuta. Alleen lezen."
          : "Demo · Reken met de ontvangstdatum of bekijk afzonderlijke voorbeelddocumenten."
      }
      tabs={
        <Tabs
          tabs={[
            { id: "calculation", label: "Uitbetaling simuleren" },
            { id: "profitability", label: "Winst" },
            { id: "all", label: "Voorbeelden", count: demoInvoices.length },
            { id: "payout", label: "Uitbetalingen" },
            { id: "commission", label: "Commissie" },
            { id: "advertising", label: "Advertenties" },
            { id: "correction", label: "Correcties" },
          ]}
          active={tab}
          onChange={setTab}
        />
      }
    >
      {tab === "profitability" ? (
        <ProfitabilityDashboard />
      ) : tab === "calculation" ? (
        <ShopLanguageContext.Provider value="nl">
          <div className="bv" lang="nl">
            <PayoutPractice />
          </div>
        </ShopLanguageContext.Provider>
      ) : (
        <div>
          <Toolbar>
            <SearchInput value={q} onChange={setQ} placeholder="Zoek op periode of type…" />
            <span className="ml-auto text-[12px] text-muted-foreground">
              Historische voorbeelden · los van de berekening
            </span>
          </Toolbar>
          <DataTable columns={["Uitgegeven", "Periode", "Type", "Bedrag", "Status"]} minWidth={720}>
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
