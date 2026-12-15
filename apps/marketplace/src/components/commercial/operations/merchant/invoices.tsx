import { useCallback, useEffect, useState } from "react";
import { CheckCircle, ChevronRight, Download, FileText } from "lucide-react";
import {
  commerceApi,
  type DocumentView,
  type ServerOrder,
} from "../../../../lib/commercial/server-adapter";
import { useShopCopy } from "../../shop/i18n";
import { useMerchant } from "./format";
import { InvoicePricing } from "./invoice-pricing";
import type {
  InvoiceUsage,
  InvoicePageInfo,
} from "../../../../../../../packages/markets/invoice-usage.mjs";
import { InvoicePager } from "./invoice-pages";
import { checkOverview, useInvoiceWindow, type PageReader } from "./invoice-window";

type Route = DocumentView["route"];
export type Register = {
  page?: InvoicePageInfo;
  usage: InvoiceUsage;
  seller: string;
  company: string;
  version: number;
  route: Route;
  orders: (DocumentView & { order: string; created: number; issuedAt?: number })[];
};
export type RouteChoice = { seller: string; route: Route; version: number; acknowledged: true };

export function InvoiceRegister({
  data,
  save,
  showOrder,
  reader,
  busy = false,
  saved = false,
}: {
  data: Register;
  reader?: PageReader;
  save: (input: RouteChoice) => void;
  showOrder: (id: string) => void;
  busy?: boolean;
  saved?: boolean;
}) {
  const { t, date, money } = useMerchant();
  const [route, choose] = useState(data.route);
  const [agree, confirm] = useState(false);
  const [query, filter] = useState("");
  const [size, limit] = useState(6);
  const [offset, move] = useState(0);
  const q = query.toLowerCase().trim();
  const slice = useInvoiceWindow<Register["orders"][number]>(reader, offset, q);
  const pending = slice === undefined;
  const filtered = reader
    ? pending
      ? []
      : (slice?.rows ?? data.orders)
    : data.orders.filter(
        (o) =>
          !q ||
          [o.order, o.invoice?.id, ...(o.credits ?? []).map((c) => c.id)].some((v) =>
            v?.toLowerCase().includes(q),
          ),
      );
  const total = reader ? (slice?.total ?? reader.page.total) : filtered.length;
  return (
    <div className="md-layout" data-testid="merchant-register">
      <section className="md-paper">
        <h2 className="md-heading">
          <FileText size={20} aria-hidden />
          {t("issuer")}
        </h2>
        <p className="md-muted">{t("authorityTest")}</p>
        <fieldset className="md-sources" disabled={busy}>
          <legend className="sr-only">{t("issuer")}</legend>
          {(["seller", "delegated"] as const).map((mode) => (
            <label key={mode}>
              <input
                type="radio"
                name="issuer"
                data-testid={"issuer-" + mode}
                checked={route === mode}
                onChange={() => {
                  choose(mode);
                  confirm(false);
                }}
              />
              <span>
                <strong>{t(mode)}</strong>
                <small>{t(mode === "seller" ? "sellerInfo" : "delegatedInfo")}</small>
                {mode === data.route && (
                  <b data-testid="active-issuer" data-mode={mode}>
                    <CheckCircle aria-hidden size={15} />
                    {t("current")}
                  </b>
                )}
              </span>
            </label>
          ))}
        </fieldset>
        {route !== data.route ? (
          <div className="md-spread">
            <label className="md-confirm">
              <input
                type="checkbox"
                data-testid="issuer-consent"
                disabled={busy}
                checked={agree}
                onChange={(e) => confirm(e.target.checked)}
              />
              {t(route === "delegated" ? "mandate" : "consent")}
            </label>
            <button
              type="button"
              className="md-primary"
              data-testid="issuer-save"
              disabled={busy || !agree}
              onClick={() =>
                save({ seller: data.seller, version: data.version, route, acknowledged: true })
              }
            >
              {t("save")}
            </button>
          </div>
        ) : (
          saved && (
            <p role="status" className="md-empty">
              {t("saved")}
            </p>
          )
        )}
      </section>
      <InvoicePricing
        usage={data.usage}
        orders={data.orders}
        reader={reader}
        showOrder={showOrder}
      />
      <section className="md-paper">
        <div className="md-spread">
          <h2 className="md-heading">
            {t("documentBook")}
            <span>{pending ? "…" : total}</span>
          </h2>
          <input
            type="search"
            className="md-field"
            data-testid="invoice-filter"
            autoComplete="off"
            maxLength={150}
            aria-label={t("searchInvoice")}
            placeholder={t("searchInvoice")}
            value={query}
            onChange={(e) => {
              filter(e.target.value);
              move(0);
              limit(6);
            }}
          />
        </div>
        {reader && (
          <InvoicePager
            name="invoice-docs"
            offset={offset}
            total={total}
            move={move}
            disabled={pending}
          />
        )}
        {pending ? (
          <p role="status" aria-busy="true">
            {t("documentBook")}…
          </p>
        ) : !filtered.length ? (
          <p role="status" className="md-muted">
            {t("emptyRoute")}
          </p>
        ) : (
          <div className="md-docs">
            {filtered.slice(0, reader ? undefined : size).map((d) => (
              <button
                type="button"
                key={d.order}
                data-testid="invoice-row"
                data-source={d.route}
                onClick={() => showOrder(d.order)}
              >
                <span>
                  <strong>
                    <bdi>#{d.order.slice(-8).toUpperCase()}</bdi> · {date(d.created)}
                  </strong>
                  <small>{t(d.route)}</small>
                </span>
                <span>
                  {d.invoice ? <bdi>{d.invoice.id}</bdi> : t("pending")}
                  {!!d.credits?.length && (
                    <small>
                      {t("creditTitle")} · {d.credits.length}
                    </small>
                  )}
                </span>
                {d.invoice && (
                  <strong>
                    <bdi>{money(d.invoice.totalCents)}</bdi>
                  </strong>
                )}
                <ChevronRight size={17} aria-hidden />
              </button>
            ))}
          </div>
        )}
        {!reader && filtered.length > size && (
          <button type="button" className="md-link" onClick={() => limit(size + 10)}>
            {t("more")}
          </button>
        )}
      </section>
    </div>
  );
}
const readPage: PageReader["read"] = (input, signal) =>
  commerceApi("merchant-invoice-pages", input, signal);
export function ConnectedInvoices({
  seller,
  company,
  showOrder,
}: {
  seller: string;
  company: string;
  showOrder: (id: string) => void;
}) {
  const { t } = useMerchant();
  const [current, update] = useState<Register | null>(null);
  const [busy, working] = useState(false),
    [error, warn] = useState(false);
  const [attempt, load] = useState(0),
    [saved, setSaved] = useState(false);
  const [stale, markStale] = useState(false);
  const onStale = useCallback(() => {
    markStale(true);
    setSaved(false);
    update(null);
    warn(true);
  }, []);
  useEffect(() => {
    let active = true;
    commerceApi<Register>("merchant-invoicing")
      .then((r) => {
        if (!active) return;
        if (r.seller !== seller || r.company !== company) throw Error();
        checkOverview(r);
        update(r);
      })
      .catch(() => {
        if (active) warn(true);
      });
    return () => {
      active = false;
    };
  }, [attempt, seller, company]);
  const save = async (input: RouteChoice) => {
    if (busy) return;
    working(true);
    setSaved(false);
    try {
      const reply = await commerceApi<Pick<Register, "route" | "version">>(
        "merchant-invoicing",
        input,
      );
      if (reply.version !== input.version + 1 || reply.route !== input.route) throw Error();
      setSaved(true);
      update(null);
      load((v) => v + 1);
    } catch {
      warn(true);
      update(null);
    } finally {
      working(false);
    }
  };
  if (error)
    return (
      <div role="alert">
        {t(stale ? "invoiceStale" : "unavailable")}{" "}
        <button
          type="button"
          className="md-outline"
          onClick={() => {
            warn(false);
            markStale(false);
            load((v) => v + 1);
          }}
        >
          {t("reload")}
        </button>
      </div>
    );
  if (!current || current.seller !== seller || current.company !== company)
    return (
      <p role="status" aria-busy="true">
        {t("invoices")}…
      </p>
    );
  return (
    <InvoiceRegister
      key={JSON.stringify([seller, company, current.version, current.page?.revision])}
      reader={current.page ? { page: current.page, read: readPage, stale: onStale } : undefined}
      data={current}
      busy={busy}
      saved={saved}
      save={(input) => void save(input)}
      showOrder={showOrder}
    />
  );
}

export function DocumentReceipt({
  view,
  order,
  seller,
}: {
  view: DocumentView;
  order: Pick<ServerOrder, "lines" | "id">;
  seller: string;
}) {
  const { t, money } = useMerchant(),
    copy = useShopCopy();
  const { invoice, credits = [] } = view;
  if (!invoice) return null;
  const lines = order.lines.filter((l) => l.sellerId === seller);
  const shipping =
    invoice.totalCents - lines.reduce((v, l) => v + l.quantity * l.unitPriceCents, 0);
  if (!Number.isSafeInteger(shipping) || shipping < 0)
    return <p role="alert">{t("unavailable")}</p>;
  function download() {
    if (!invoice) return;
    const text = [
      t("testDocument"),
      "BORVAT · " + view.shop,
      t(view.route),
      order.id,
      "",
      t("documentTitle") + " · " + invoice.id,
      ...lines.map((l) =>
        [l.quantity + " × " + copy(l.title), l.skuId, money(l.quantity * l.unitPriceCents)].join(
          " · ",
        ),
      ),
      t("delivery") + " · " + money(shipping),
      "EUR · " + money(invoice.totalCents),
      ...credits.map((c) => [t("creditTitle"), c.id, money(-c.totalCents)].join(" · ")),
      "",
      t("testDocument"),
    ].join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\ufeff" + text], { type: "text/plain;charset=utf-8" }),
    );
    const tag = document.createElement("a");
    tag.href = url;
    tag.download = "BORVAT-TEST-" + order.id + "-" + seller + ".txt";
    document.body.append(tag);
    tag.click();
    tag.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  return (
    <div className="md-layout">
      <details className="md-receipt" data-testid="invoice-document" data-route={view.route}>
        <summary>
          {t("documentTitle")} · <bdi>{view.shop}</bdi> · <bdi>{money(invoice.totalCents)}</bdi>
        </summary>
        <p>{t(view.route)}</p>
        <p>
          <bdi>{invoice.id}</bdi>
        </p>
        {credits.map((c) => (
          <p key={c.id}>
            {t("creditTitle")} · <bdi>{c.id}</bdi> · <bdi>{money(-c.totalCents)}</bdi>
          </p>
        ))}
        <button type="button" className="md-link" data-testid="invoice-download" onClick={download}>
          <Download aria-hidden size={16} />
          {t("getDoc")}
        </button>
        <small>{t("testDocument")}</small>
      </details>
    </div>
  );
}
