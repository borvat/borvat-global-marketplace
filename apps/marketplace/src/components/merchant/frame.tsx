import { digits, status, when } from "./display";
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  Boxes,
  Building2,
  ClipboardList,
  LayoutDashboard,
  RefreshCw,
  Store,
  Truck,
  Warehouse,
} from "lucide-react";
import { BorvatMark } from "../commercial/shop/brand";
import {
  useActiveSellerWorkspace,
  workspaceKey,
  type SellerWorkspace,
} from "@/hooks/useSellerData";
import { type Scope } from "@/lib/catalog/workspace-access";

const navigation = [
  ["manager", "Bedrijf", "/seller/manager", LayoutDashboard],
  ["catalog", "Catalogus", "/seller/catalog", Boxes],
  ["inventory", "Voorraad", "/seller/inventory", Warehouse],
  ["shipping", "Verzending", "/seller/shipping", Truck],
  ["store", "Winkelprofiel", "/seller/store", Store],
  ["stores", "Alle winkels", "/seller/stores", Building2],
] as const;
type Page = (typeof navigation)[number][0];
export const panel = "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6";
export const field =
  "block mt-1.5 min-h-12 w-full min-w-0 max-w-full rounded-xl border border-slate-500 bg-white px-3 text-base font-medium text-slate-900 focus-visible:outline-2 focus-visible:outline-brand";
export const action =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-brand hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60";
export const primary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-bold text-white hover:bg-[#0c2760] disabled:cursor-not-allowed disabled:opacity-60";
export function Message({ children, refresh }: { children: ReactNode; refresh?: () => void }) {
  return (
    <div className={panel + " flex flex-wrap items-center justify-between gap-3"}>
      <div role={refresh ? "alert" : "status"}>{children}</div>
      {refresh && (
        <button type="button" className={action} onClick={refresh}>
          <RefreshCw aria-hidden size={16} />
          Opnieuw laden
        </button>
      )}
    </div>
  );
}
export function Frame({
  title,
  page,
  children,
}: {
  title: string;
  page: Page;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#f3f6fb] pb-14 text-slate-900 [overflow-wrap:anywhere] [--bv-spark:#f96647]">
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-[1270px] px-4 sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-1 sm:py-3">
            <Link
              className="inline-flex min-h-11 items-center gap-2 text-brand [&_svg]:w-24 sm:[&_svg]:w-28"
              to="/"
              aria-label="BORVAT home"
            >
              <BorvatMark />
              <span className="hidden border-l border-slate-300 pl-3 font-semibold sm:inline">
                Bedrijfsbeheer
              </span>
            </Link>
            <Link
              to="/seller/dashboard"
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-brand underline underline-offset-4"
            >
              <ClipboardList size={17} aria-hidden />
              Verkoopaccount
            </Link>
          </div>
          <nav
            className="flex flex-wrap gap-1 pb-2 sm:pb-3 text-sm font-bold"
            aria-label="Bedrijfsbeheer"
          >
            {navigation.map(([id, text, to, Icon]) => (
              <Link
                key={id}
                to={to}
                className={`flex min-h-11 items-center gap-2 rounded-xl px-2.5 sm:px-4 ${page === id ? "bg-brand text-white" : "text-slate-700 hover:bg-accent"}`}
                activeOptions={{ exact: true }}
              >
                <Icon className="hidden sm:block" size={17} aria-hidden />
                {text}
              </Link>
            ))}
          </nav>
        </div>
      </div>
      <div className="mx-auto flex max-w-[1270px] flex-col gap-3 sm:gap-5 px-4 pt-3 sm:px-7 sm:pt-7">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
        {children}
      </div>
    </div>
  );
}

export type Choice = { member: SellerWorkspace; scope: Scope };
type Directory = ReturnType<typeof useActiveSellerWorkspace>;
export function DirectoryCheck({ data, children }: { data: Directory; children: ReactNode }) {
  if (data.isLoading || data.checking) return <Message>Bedrijven controleren…</Message>;
  if (data.error || !data.actor)
    return (
      <Message refresh={() => void data.refresh()}>
        Je bedrijven zijn niet beschikbaar. Controleer je account en probeer het opnieuw.
      </Message>
    );
  if (!data.workspaces.length)
    return (
      <Message>
        Er is nog geen bedrijf aan dit account gekoppeld.{" "}
        <Link className="font-bold text-brand underline" to="/seller/onboarding">
          Bekijk je aanmelding
        </Link>
      </Message>
    );
  return <>{children}</>;
}
export function Workspace({
  title,
  page,
  children,
}: {
  title: string;
  page: Page;
  children: (choice: Choice) => ReactNode;
}) {
  const d = useActiveSellerWorkspace();
  const active = d.active;
  return (
    <Frame page={page} title={title}>
      <DirectoryCheck data={d}>
        <div className="grid gap-1.5 rounded-2xl bg-brand p-3 text-white sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-6 sm:p-5">
          <label className="min-w-0 text-sm font-bold">
            Bedrijf en winkel
            <select
              className={field + " focus-visible:outline-white"}
              value={active ? workspaceKey(active) : ""}
              onChange={(e) => {
                const chosen = d.workspaces.find((w) => workspaceKey(w) === e.currentTarget.value);
                if (chosen) d.select(chosen);
              }}
            >
              <option value="" disabled>
                Kies je werkruimte
              </option>
              {d.workspaces.map((w) => (
                <option key={workspaceKey(w)} value={workspaceKey(w)}>
                  {w.company_name} · {w.store_name ?? "Nog geen winkel"}
                  {w.store_status && w.store_status !== "active"
                    ? ` (${status(w.store_status)})`
                    : ""}
                </option>
              ))}
            </select>
          </label>
          <div className="text-sm leading-relaxed text-blue-50" role="status">
            {active ? (
              <>
                <strong className="text-white sm:text-base">{active.company_name}</strong>
                {" · "}
                {active.store_name
                  ? `${active.store_name} · ${status(active.store_status)}`
                  : "Geen gekoppelde winkel"}
              </>
            ) : (
              "Kies één bedrijf. Je keuze blijft alleen in dit tabblad bewaard."
            )}
          </div>
        </div>
        {active && d.actor && (
          <div key={d.actor + workspaceKey(active)} className="min-w-0 space-y-3 sm:space-y-5">
            {children({
              member: active,
              scope: { actor: d.actor, company: active.company_id, store: active.store_id },
            })}
          </div>
        )}
      </DirectoryCheck>
    </Frame>
  );
}

export const pageSize = 24;
export function Pager({
  page,
  total,
  setPage,
}: {
  page: number;
  total: number;
  setPage: (page: number) => void;
}) {
  const start = page * pageSize,
    end = Math.min(total, start + pageSize);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <span role="status" className="text-sm font-bold tabular-nums">
        {total
          ? `${digits.format(start + 1)} – ${digits.format(end)} van ${digits.format(total)}`
          : "Geen resultaten"}
      </span>
      {total > pageSize && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={action}
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            Vorige
          </button>
          <button
            type="button"
            className={action}
            disabled={end >= total}
            onClick={() => setPage(page + 1)}
          >
            Volgende
          </button>
        </div>
      )}
    </div>
  );
}
export function Updated({ at, refresh }: { at: number; refresh: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm text-slate-600">Opgehaald op {when(at)} (Amsterdam)</span>
      <button
        type="button"
        onClick={refresh}
        className={action + " shrink-0"}
        aria-label="Vernieuwen"
        title="Vernieuwen"
      >
        <RefreshCw size={16} aria-hidden />
        <span className="hidden sm:inline">Vernieuwen</span>
      </button>
    </div>
  );
}
