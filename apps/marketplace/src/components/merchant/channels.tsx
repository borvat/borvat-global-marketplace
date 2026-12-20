import { sameStore } from "@/lib/catalog/workspace-access";
import { status, when, digits } from "./display";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useActiveSellerWorkspace } from "@/hooks/useSellerData";
import {
  channel,
  listing,
  listingRows,
  type ChannelRow,
  type ChannelReport,
} from "@/lib/catalog/store-register";
import {
  type Choice,
  DirectoryCheck,
  Frame,
  Message,
  Pager,
  Updated,
  field,
  panel,
  action,
  pageSize,
} from "./frame";
import { StoreLink } from "./stores";

function ChannelSummary({ report, company }: { report: ChannelReport; company: string }) {
  if (report.state !== "ready") return null;
  const { account, shop } = report;
  return (
    <section className={panel} aria-label="Kanaalgegevens">
      <p className="text-sm text-slate-600">
        {company} · {shop ? shop.display_name : account.provider}
      </p>
      <h2 className="mt-1 text-xl font-extrabold">{account.display_name}</h2>
      <p className="mt-1 font-bold text-brand">
        Kanaal ∙ {status(account.status)} · {status(account.control_state)}
      </p>
      <p className="mt-2 text-sm text-slate-600">
        Het laatst doorgegeven aantal is geen magazijnsaldo. De status van een publicatie bevestigt
        niet dat een klant nu kan bestellen.
      </p>
      {!report.canReadPublication && (
        <p className="mt-1 text-sm font-bold text-amber-900">
          Je kunt voor dit kanaal geen publicaties controleren.
        </p>
      )}
    </section>
  );
}
function Offer({ entry, detail = false }: { entry: ChannelRow; detail?: boolean }) {
  const { p, row, offer, publication } = entry;
  const name = p?.title ?? (offer?.offer_type === "bundle" ? "Bundel" : "Zonder productnaam");
  const items = [
    ["Aanbod", status(row.status)],
    ["Publicatie", status(publication?.publication_status ?? null)],
    ["Eenheden per kanaalregel", digits.format(row.units_per_offer)],
    ["Laatst doorgegeven", digits.format(row.published_quantity)],
  ];
  if (offer)
    items.push(
      ["Aanbodtype", status(offer.offer_type)],
      ["Status van de koppeling", status(offer.status)],
      ["Aantal per aanbieding", digits.format(offer.quantity_per_offer)],
    );
  if (detail)
    items.push(
      ["Kanaalbeheer", status(row.control_state)],
      [
        "Kanaallimiet",
        row.channel_cap === null ? "Niet vastgelegd" : digits.format(row.channel_cap),
      ],
      ["Kanaalversie", digits.format(row.published_version)],
      [
        "Laatste synchronisatie",
        row.last_published_at ? when(row.last_published_at) : "Niet vastgelegd",
      ],
      ["Publicatieversie", publication ? digits.format(publication.version) : "Niet bevestigd"],
      [
        "Publicatiestatus gewijzigd",
        publication ? when(publication.status_changed_at) : "Niet bevestigd",
      ],
      ["Aangemaakt", when(row.created_at)],
      ["Bijgewerkt", when(row.updated_at)],
    );
  return (
    <article className={detail ? panel : "p-4 sm:px-5"}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          {p && (
            <p className="text-sm text-slate-600">
              <bdi>{p.code}</bdi>
            </p>
          )}
          <h3 className="text-lg font-bold">
            <bdi>{name}</bdi>
          </h3>
          {detail && (
            <p className="text-sm text-slate-600">
              Externe referentie ∙ <bdi>{row.external_listing_id ?? "Niet vastgelegd"}</bdi>
            </p>
          )}
          {detail && !!p?.barcodes.length && (
            <p className="text-sm text-slate-600">GTIN van de SKU ∙ {p.barcodes.join(", ")}</p>
          )}
        </div>
        {!detail && (
          <Link
            className={action}
            aria-label={`Details van ${name} ${p?.code ?? row.id}`}
            to="/seller/listings/$listingId"
            params={{ listingId: row.id }}
          >
            Details
            <ArrowRight size={16} aria-hidden />
          </Link>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {items.map(([label, value]) => (
          <div key={label} className="text-sm">
            <dt className="text-slate-600">{label}</dt>
            <dd className="mt-0.5 font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {detail && (
        <p className="mt-4 text-sm text-slate-600">
          Tijden in Amsterdam. De kanaalregel en de verpakking blijven afzonderlijk geregistreerd.
        </p>
      )}
    </article>
  );
}
function List({ choice }: { choice: Choice }) {
  const [needle, search] = useState(""),
    [page, go] = useState(0),
    [filter, setFilter] = useState("all");
  const q = useQuery({
    queryKey: ["merchant", "channel", choice.scope],
    queryFn: () => channel(supabase, choice.scope),
    gcTime: 0,
    retry: false,
  });
  const refresh = () => void q.refetch();
  if (q.isFetching || q.isPending) return <Message>Verkoopkanaal controleren…</Message>;
  const report = q.data;
  if (q.isError || !report || !report.shop || !sameStore(choice.member, report.shop))
    return (
      <Message refresh={refresh}>
        Het aanbod kon niet volledig worden gecontroleerd. Controleer je toegang of probeer het
        opnieuw.
      </Message>
    );
  if (report.state === "denied")
    return (
      <Message refresh={refresh}>
        Je hebt geen toegang tot de catalogus of het verkoopkanaal van deze winkel.
      </Message>
    );
  if (report.state !== "ready")
    return <Message>Geen gekoppeld BORVAT-kanaal gevonden voor deze winkel.</Message>;
  const rows = listingRows(report, needle, filter);
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1));
  return (
    <>
      <Updated at={q.dataUpdatedAt} refresh={refresh} />
      <ChannelSummary report={report} company={choice.member.company_name} />
      <Link to="/seller/stores/$storeId" params={{ storeId: report.shop.id }} className={action}>
        Winkelgegevens
      </Link>
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,auto)]">
        <label className="min-w-0 text-sm font-bold">
          Zoeken in aanbod
          <input
            type="search"
            className={field}
            maxLength={200}
            value={needle}
            placeholder="SKU, GTIN, product of referentie"
            onChange={(e) => {
              search(e.currentTarget.value);
              go(0);
            }}
          />
        </label>
        <label className="min-w-0 text-sm font-bold">
          Status van aanbod
          <select
            className={field}
            value={filter}
            onChange={(e) => {
              setFilter(e.currentTarget.value);
              go(0);
            }}
          >
            <option value="all">Alle statussen</option>
            {["draft", "active", "inactive", "archived"].map((k) => (
              <option key={k} value={k}>
                {status(k)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Pager page={current} total={rows.length} setPage={go} />
      {rows.length ? (
        <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white shadow-sm">
          {rows.slice(current * pageSize, (current + 1) * pageSize).map((entry) => (
            <Offer key={entry.row.id} entry={entry} />
          ))}
        </div>
      ) : (
        <Message>Geen aanbod gevonden voor deze selectie.</Message>
      )}
    </>
  );
}
export function ChannelList({ id }: { id: string }) {
  return (
    <StoreLink id={id} title="Winkelaanbod">
      {(choice) => <List choice={choice} />}
    </StoreLink>
  );
}
export function ChannelDetail({ id }: { id: string }) {
  const data = useActiveSellerWorkspace();
  return (
    <Frame page="stores" title="Aanbodgegevens">
      <DirectoryCheck data={data}>
        {data.actor && (
          <Detail key={data.actor + id} id={id} actor={data.actor} workspaces={data.workspaces} />
        )}
      </DirectoryCheck>
    </Frame>
  );
}
function Detail({
  actor,
  id,
  workspaces,
}: {
  actor: string;
  id: string;
  workspaces: ReturnType<typeof useActiveSellerWorkspace>["workspaces"];
}) {
  const q = useQuery({
    queryKey: ["merchant", "listing", actor, id],
    queryFn: () => listing(supabase, actor, id),
    gcTime: 0,
    retry: false,
  });
  const refresh = () => void q.refetch();
  if (q.isFetching || q.isPending) return <Message>Aanbod controleren…</Message>;
  const report = q.data;
  const member =
    report &&
    workspaces.find(
      (w) => w.company_id === report.scope.company && (!report.shop || sameStore(w, report.shop)),
    );
  if (q.isError || !report || !member)
    return <Message refresh={refresh}>Dit aanbod is niet beschikbaar voor dit account.</Message>;
  return (
    <>
      <div>
        {report.shop ? (
          <Link
            to="/seller/stores/$storeId/listings"
            params={{ storeId: report.shop.id }}
            className={action}
          >
            Terug naar winkelaanbod
          </Link>
        ) : (
          <Link to="/seller/stores" className={action}>
            Alle winkels
          </Link>
        )}
      </div>
      <Updated at={q.dataUpdatedAt} refresh={refresh} />
      <ChannelSummary report={report} company={member.company_name} />
      <Offer entry={report.item} detail />
    </>
  );
}
