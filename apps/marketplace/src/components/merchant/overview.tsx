import { sameStore } from "@/lib/catalog/workspace-access";
import { digits, actions } from "./display";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Boxes, Store, Warehouse as WarehouseIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { warehouse, registerRows, type Warehouse } from "@/lib/catalog/warehouse-register";
import { type Choice, Workspace, Message, Updated, action, panel } from "./frame";

export function WarehouseRead({
  choice,
  children,
}: {
  choice: Choice;
  children: (data: Warehouse) => ReactNode;
}) {
  const q = useQuery({
    queryKey: ["merchant", "warehouse", choice.scope],
    retry: false,
    gcTime: 0,
    queryFn: () => warehouse(supabase, choice.scope),
  });
  const refresh = () => void q.refetch();
  if (q.isFetching || q.isPending) return <Message>Catalogus en voorraad controleren…</Message>;
  if (
    q.isError ||
    !q.data ||
    (choice.scope.store ? !sameStore(choice.member, q.data.shop) : q.data.shop !== null)
  )
    return (
      <Message refresh={refresh}>
        De gegevens konden niet volledig worden gecontroleerd. Controleer je toegang of laad ze
        opnieuw.
      </Message>
    );
  return (
    <>
      <Updated at={q.dataUpdatedAt} refresh={refresh} />
      {children(q.data)}
    </>
  );
}
export function StockSummary({ report, company }: { report: Warehouse; company: string }) {
  const totals = report.totals;
  if (!totals)
    return (
      <Message>
        Voorraadgegevens zijn voor dit account niet beschikbaar. De catalogus blijft leesbaar.
      </Message>
    );
  const quantities = [
    ["Geteld", totals.recorded],
    ["Overig", totals.other],
    ["Verkoopbaar", totals.sellable],
    ["Gereserveerd", totals.reserved],
    ["Vrij", totals.free],
  ] as const;
  return (
    <section className={panel} aria-labelledby="stock-company">
      <h2 className="flex items-start gap-2 text-lg font-bold" id="stock-company">
        <WarehouseIcon size={20} aria-hidden className="mt-1 shrink-0" />
        Voorraad van {company}
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Alle magazijnen van je bedrijf samen. Dit is geen toewijzing aan één winkel.
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 lg:gap-3">
        {quantities.map(([text, n], i) => (
          <div
            key={text}
            className={`flex flex-col-reverse items-start rounded-xl p-3 sm:p-4 ${i === 4 ? "col-span-2 bg-[#d6f6ed] text-[#07523e] sm:col-span-1" : "bg-slate-100"}`}
          >
            <dt className="mt-1 text-sm font-medium">{text}</dt>
            <dd className="text-2xl font-extrabold tabular-nums sm:text-3xl">{digits.format(n)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-slate-600">
        Vrij is verkoopbaar min open reserveringen per SKU, met een minimum van nul. Overig telt
        niet mee.
      </p>
      {(totals.unrecorded > 0 || totals.shortage > 0) && (
        <div className="mt-2 text-sm font-semibold text-amber-900">
          {totals.unrecorded > 0 && (
            <p>Zonder saldo en buiten de telling ∙ {digits.format(totals.unrecorded)} SKU’s</p>
          )}
          {totals.shortage > 0 && (
            <p>Tekort bij open reserveringen ∙ {digits.format(totals.shortage)} stuks</p>
          )}
        </div>
      )}
    </section>
  );
}
export function Overview() {
  return (
    <Workspace title="Bedrijfsoverzicht" page="manager">
      {(choice) => (
        <WarehouseRead choice={choice}>
          {(report) => (
            <>
              <StockSummary report={report} company={choice.member.company_name} />
              <section className="grid gap-3 md:grid-cols-2">
                <div className={panel}>
                  <div className="mb-1 flex items-center gap-2 font-bold text-brand">
                    <Boxes size={20} aria-hidden />
                    Bedrijfscatalogus
                  </div>
                  <h2 className="text-2xl font-bold">{digits.format(report.items.length)} SKU’s</h2>
                  <p className="mb-3 mt-2 text-sm text-slate-600">
                    Controleer de productkoppeling, verpakking en GTIN van elk artikel.
                  </p>
                  <Link className={action} to="/seller/catalog">
                    Catalogus bekijken
                    <ArrowRight size={16} aria-hidden />
                  </Link>
                </div>
                <div className={panel}>
                  <div className="mb-1 flex items-center gap-2 font-bold text-brand">
                    <Store size={20} aria-hidden />
                    Winkel
                  </div>
                  <h2 className="text-2xl font-bold">
                    {report.shop?.display_name ?? "Nog niet gekoppeld"}
                  </h2>
                  <p className="mb-3 mt-2 text-sm text-slate-600">
                    Bekijk het verkoopkanaal, de aantallen en de laatst bekende publicatie.
                  </p>
                  {report.shop ? (
                    <Link
                      className={action}
                      to="/seller/stores/$storeId/listings"
                      params={{ storeId: report.shop.id }}
                    >
                      Winkelaanbod bekijken
                      <ArrowRight size={16} aria-hidden />
                    </Link>
                  ) : (
                    <Link to="/seller/onboarding" className={action}>
                      Naar je aanmelding
                    </Link>
                  )}
                </div>
              </section>
              {report.totals && (
                <section aria-labelledby="company-attention">
                  <h2 id="company-attention" className="mb-3 text-xl font-extrabold">
                    Eerst controleren
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {actions.map(([stock, name, hint]) => {
                      const count = registerRows(report.items, { stock, q: "" }).length;
                      return (
                        <Link
                          key={stock}
                          to="/seller/inventory"
                          search={{ stock }}
                          className={panel + " flex flex-col gap-1 hover:border-brand"}
                        >
                          <span className="flex items-center justify-between text-2xl font-extrabold text-brand">
                            {digits.format(count)}
                            <ArrowRight size={17} aria-hidden />
                          </span>
                          <span className="font-bold">{name}</span>
                          <span className="text-sm text-slate-600">{hint}</span>
                        </Link>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </WarehouseRead>
      )}
    </Workspace>
  );
}
