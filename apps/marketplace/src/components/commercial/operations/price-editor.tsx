import { useRef, useState } from "react";
import { Download, FileUp, Search, ArrowRight } from "lucide-react";
import { useShopCopy, useShopMoney, useShopText } from "../shop/i18n";
import { normalizeSearch } from "../../../lib/commercial/product-listing";
import {
  priceTemplate,
  parsePriceFile,
  makePriceLine,
  maxPriceFileBytes,
  PriceFileError,
  fromCents,
  type PriceLine,
  type PriceCommand,
} from "../../../lib/commercial/price-files";
import { PricePaste } from "./merchant/price-paste";
import { PriceChanges } from "./price-changes";
import type { OperatorOffer } from "./server-offers";

type Props = {
  seller: string;
  version: number;
  offers: OperatorOffer[];
  submit: (input: PriceCommand) => void;
};
function downloadTemplate(content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = "BORVAT-TEST-prices.csv";
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
    }
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
export function PriceEditor({ seller, version, offers, submit }: Props) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText();
  const target = { seller, version };
  const [query, search] = useState(""),
    [size, show] = useState(5),
    [prices, edit] = useState(new Map<string, string>());
  const [fileBusy, wait] = useState(false),
    [err, report] = useState<PriceFileError | null>(null),
    [preview, review] = useState<PriceLine[] | null>(null);
  const file = useRef<HTMLInputElement>(null),
    top = useRef<HTMLHeadingElement>(null);
  const focus = () => requestAnimationFrame(() => top.current?.focus());
  const rows = offers.filter((o) =>
    normalizeSearch([copy(o.info.title), o.sku, o.id, o.gtin ?? ""].join(" ")).includes(
      normalizeSearch(query),
    ),
  );
  const fail = (e: unknown) => {
    report(e instanceof PriceFileError ? e : new PriceFileError("file"));
    focus();
  };
  function prepare() {
    try {
      const lines: PriceLine[] = [];
      for (const o of offers) {
        const next = makePriceLine(o, prices.get(o.id) ?? "");
        if (next) lines.push(next);
      }
      if (!lines.length) throw new PriceFileError("none");
      if (lines.length > 50) throw new PriceFileError("limit");
      report(null);
      review(lines);
      focus();
    } catch (e) {
      fail(e);
    }
  }
  const load = async (picked: File) => {
    wait(true);
    report(null);
    try {
      if (picked.size > maxPriceFileBytes) throw new PriceFileError("size");
      const lines = parsePriceFile(await picked.text(), target, offers);
      edit(new Map(lines.map((l) => [l.offerId, fromCents(l.after)])));
      review(lines);
      focus();
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  };
  return (
    <div
      className="min-w-0 space-y-3 rounded-xl border bg-slate-50 p-3 text-sm"
      data-testid="price-editor"
    >
      <h3 tabIndex={-1} ref={top} className="font-bold text-primary">
        {copy(preview ? "Controleer je prijsvoorstel" : "Nieuwe prijzen invoeren")}
        {preview && " · " + preview.length}
      </h3>
      {err && (
        <p data-testid="price-file-error" role="alert" className="font-semibold text-red-800">
          {err.row ? copy("Rij") + " " + err.row + " · " : null}
          {copy(err.message)}
        </p>
      )}
      {preview ? (
        <>
          <p>
            {copy("De huidige prijzen blijven zichtbaar tot de goedkeuring van je hele voorstel.")}
          </p>
          <PriceChanges lines={preview} offers={offers} />
          <p className="text-xs">
            {copy(
              "Prijzen gelden per verpakking en voor alle bestemmingen van het aanbod. Verzendkosten kunnen veranderen.",
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="price-back"
              className="brv-cta-quiet"
              onClick={() => {
                review(null);
                focus();
              }}
            >
              {copy("Aanpassen")}
            </button>
            <button
              type="button"
              className="brv-cta"
              data-testid="price-submit"
              onClick={() => submit({ ...target, action: "propose", lines: preview })}
            >
              {copy("Voorstel indienen")} ({preview.length})
            </button>
          </div>
        </>
      ) : (
        <fieldset className="min-w-0 space-y-3" disabled={fileBusy}>
          <p>{copy("Pas tot 50 prijzen aan. Laat andere velden leeg.")}</p>
          {!prices.size && offers.some((o) => o.gtin !== undefined) && (
            <PricePaste
              offers={offers}
              seller={seller}
              ready={(lines) => {
                report(null);
                edit(new Map(lines.map((l) => [l.offerId, fromCents(l.after)])));
                review(lines);
                focus();
              }}
            />
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="brv-cta-quiet"
              data-testid="price-template"
              onClick={() => {
                try {
                  downloadTemplate(priceTemplate(target, offers));
                } catch (e) {
                  fail(e);
                }
              }}
            >
              <Download size={16} aria-hidden />
              {copy("CSV-sjabloon")}
            </button>
            <button
              type="button"
              className="brv-cta-quiet"
              disabled={!!prices.size}
              onClick={() => file.current?.click()}
            >
              <FileUp size={16} aria-hidden />
              {copy("Prijzen uit CSV")}
            </button>
            <input
              type="file"
              hidden
              accept=".csv,text/csv"
              data-testid="price-import"
              ref={file}
              disabled={!!prices.size}
              onChange={(e) => {
                const picked = e.currentTarget.files?.[0];
                e.target.value = "";
                if (picked) void load(picked);
              }}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {copy("Gebruik het ongewijzigde CSV-sjabloon. Vul alleen new_eur in.")}
          </p>
          <label className="flex min-w-0 items-center gap-2 rounded-lg border bg-white px-3">
            <Search aria-hidden size={17} className="shrink-0" />
            <input
              className="h-11 min-w-0 flex-1"
              type="search"
              data-testid="price-search"
              aria-label={copy("Zoek op product of SKU")}
              placeholder={copy("Zoek op product of SKU")}
              value={query}
              onChange={(e) => {
                search(e.target.value);
                show(5);
              }}
            />
          </label>
          {!rows.length && <p>{t.noResults}</p>}
          <ul className="divide-y rounded-xl bg-white">
            {rows.slice(0, size).map((o) => {
              const v = prices.get(o.id) ?? "";
              let invalid = false;
              try {
                makePriceLine(o, v);
              } catch {
                invalid = true;
              }
              return (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <strong>{copy(o.info.title)}</strong>
                    <p className="text-xs text-muted-foreground">
                      <bdi>{o.sku}</bdi> · {t.perPack(o.pack)}
                    </p>
                    <p className="font-semibold">
                      {copy("Huidige prijs")} · <bdi>{money(o.price)}</bdi>
                    </p>
                  </div>
                  <label className="flex min-w-0 flex-wrap items-center gap-2 font-semibold">
                    {copy("Nieuwe prijs")} (€)
                    <span className="sr-only">
                      {copy(o.info.title)} {o.sku}
                    </span>
                    <input
                      data-testid={"price-entry-" + o.id}
                      className="h-11 w-28 max-w-full rounded-lg border border-input px-3 tabular-nums"
                      inputMode="decimal"
                      maxLength={10}
                      dir="ltr"
                      aria-invalid={invalid}
                      placeholder={fromCents(o.price)}
                      value={v}
                      onChange={(e) => {
                        const n = new Map(prices);
                        if (e.target.value) n.set(o.id, e.target.value);
                        else n.delete(o.id);
                        report(null);
                        edit(n);
                      }}
                    />
                  </label>
                  {invalid && (
                    <p className="basis-full text-xs font-semibold text-red-800">
                      {copy(
                        "Voer een prijs van € 0,01 tot € 1.000.000,00 met maximaal twee decimalen in.",
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {rows.length > size && (
            <button type="button" className="bv-link" onClick={() => show(size + 10)}>
              {copy("Meer tonen")} ({rows.length - size})
            </button>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="price-preview"
              disabled={!prices.size}
              className="brv-cta"
              onClick={prepare}
            >
              {copy("Voorstel bekijken")}{" "}
              <ArrowRight size={16} className="rtl:rotate-180" aria-hidden />
            </button>
            {!!prices.size && (
              <button
                type="button"
                data-testid="price-reset"
                className="brv-cta-quiet"
                onClick={() => {
                  edit(new Map());
                  report(null);
                  focus();
                }}
              >
                {copy("Invoer wissen")} ({prices.size})
              </button>
            )}
          </div>
        </fieldset>
      )}
    </div>
  );
}
