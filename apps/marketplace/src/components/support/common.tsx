import { RefreshCw, ShieldCheck } from "lucide-react";
import { defect, type Detail, type Summary } from "@/lib/support/contract";
import type { FormatHelp } from "./words";
import { action, panel } from "./style";

export function Problem({ error, f, retry }: { error: unknown; f: FormatHelp; retry: () => void }) {
  const why = defect(error);
  return (
    <section className={panel + " space-y-3"} data-testid="help-problem">
      <p role="alert" className="font-semibold text-red-900">
        {f.text(why)}
      </p>
      <button type="button" className={action} onClick={retry}>
        <RefreshCw size={17} aria-hidden />
        {f.text("retry")}
      </button>
    </section>
  );
}
export function Phase({ row, f }: { row: Summary; f: FormatHelp }) {
  return (
    <span
      className={
        "inline-flex max-w-full items-center rounded-full px-2.5 py-1 text-start text-xs leading-5 font-bold " +
        (row.pending
          ? "bg-amber-100 text-amber-950"
          : row.state === "closed"
            ? "bg-slate-100 text-slate-800"
            : "bg-sky-100 text-sky-950")
      }
    >
      {f.text(row.pending ? "mine" : row.state)}
    </span>
  );
}
export function Source({ source, f }: { source: NonNullable<Detail["source"]>; f: FormatHelp }) {
  const t = f.text;
  return (
    <div
      data-testid="help-source"
      className="space-y-0.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-sm text-sky-950"
    >
      <p className="font-bold">
        <bdi>{source.title ?? t("itemFallback")}</bdi>
      </p>
      <p>
        <span className="sr-only">{t("unitHelp")} </span>
        <bdi dir="ltr">
          {source.quantity} × {f.price(source.unitCents)}
        </bdi>
      </p>
      <p className="text-xs">
        {t("itemFallback")} <bdi dir="ltr">…{source.ref.slice(-8)}</bdi>
      </p>
    </div>
  );
}
export function Destination({ label, f }: { label: string; f: FormatHelp }) {
  return (
    <p className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm font-bold text-emerald-950">
      <ShieldCheck aria-hidden className="shrink-0" size={18} />
      <span>
        {f.text("who")} · <bdi>{label}</bdi>
      </span>
    </p>
  );
}
