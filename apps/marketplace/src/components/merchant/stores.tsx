import { status, when } from "./display";
import type { ReactNode } from "react";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Building2 } from "lucide-react";
import { useActiveSellerWorkspace, workspaceKey } from "@/hooks/useSellerData";
import { supabase } from "@/integrations/supabase/client";
import { readStore, sameStore } from "@/lib/catalog/workspace-access";
import {
  type Choice,
  DirectoryCheck,
  Frame,
  Workspace,
  Message,
  Pager,
  Updated,
  field,
  panel,
  action,
  primary,
  pageSize,
} from "./frame";

export function Stores() {
  const data = useActiveSellerWorkspace();
  const [query, search] = useState(""),
    [page, go] = useState(0);
  const needle = query.trim().toLocaleLowerCase("nl-NL");
  const rows = data.workspaces.filter((w) =>
    [w.company_name, w.store_name, w.store_slug].some((s) =>
      s?.toLocaleLowerCase("nl-NL").includes(needle),
    ),
  );
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1));
  return (
    <Frame page="stores" title="Alle winkels">
      <DirectoryCheck data={data}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="min-w-0 flex-1 text-sm font-bold sm:max-w-sm">
            Bedrijf of winkel zoeken
            <input
              type="search"
              maxLength={200}
              value={query}
              className={field}
              onChange={(e) => {
                search(e.currentTarget.value);
                go(0);
              }}
            />
          </label>
          <Pager page={current} total={rows.length} setPage={go} />
        </div>
        <p className="text-sm text-slate-600">
          Open een winkel om de gegevens te bekijken. Je actieve werkruimte blijft hetzelfde tot je
          zelf wisselt.
        </p>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.slice(current * pageSize, (current + 1) * pageSize).map((w) => (
            <article
              key={workspaceKey(w)}
              className={panel + " flex min-w-0 flex-col items-start gap-2"}
            >
              <p className="flex gap-2 text-sm font-medium text-slate-600">
                <Building2 size={16} aria-hidden className="mt-0.5 shrink-0" />
                <bdi>{w.company_name}</bdi>
              </p>
              <h2 className="text-xl font-bold">{w.store_name ?? "Nog geen winkel"}</h2>
              <p className="mb-auto text-sm">
                {w.store_slug && (
                  <>
                    {w.store_slug} · {status(w.store_status)}
                  </>
                )}
              </p>
              {w.store_id ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link
                    to="/seller/stores/$storeId"
                    params={{ storeId: w.store_id }}
                    className={action}
                    aria-label={`Profiel van ${w.store_name}`}
                  >
                    Profiel
                  </Link>
                  <Link
                    to="/seller/stores/$storeId/listings"
                    params={{ storeId: w.store_id }}
                    className={action}
                    aria-label={`Aanbod van ${w.store_name}`}
                  >
                    Aanbod
                    <ArrowRight size={16} aria-hidden />
                  </Link>
                </div>
              ) : (
                <Link to="/seller/onboarding" className={action}>
                  Aanmelding bekijken
                </Link>
              )}
            </article>
          ))}
        </div>
      </DirectoryCheck>
    </Frame>
  );
}

export function Profile() {
  return (
    <Workspace title="Winkelprofiel" page="store">
      {(choice) =>
        choice.scope.store ? (
          <ReadProfile choice={choice} />
        ) : (
          <Message>
            Dit bedrijf heeft nog geen winkel.{" "}
            <Link className="font-bold text-brand underline" to="/seller/onboarding">
              Bekijk je aanmelding
            </Link>
          </Message>
        )
      }
    </Workspace>
  );
}

export function StoreLink({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: (choice: Choice, choose: () => void) => ReactNode;
}) {
  const data = useActiveSellerWorkspace();
  const member = data.workspaces.find((w) => w.store_id === id);
  return (
    <Frame title={title} page="stores">
      <DirectoryCheck data={data}>
        <div>
          <Link to="/seller/stores" className={action}>
            Alle winkels
          </Link>
        </div>
        {data.actor && member ? (
          <div className="space-y-4" key={data.actor + workspaceKey(member)}>
            {children(
              { member, scope: { actor: data.actor, company: member.company_id, store: id } },
              () => data.select(member),
            )}
          </div>
        ) : (
          <Message refresh={() => void data.refresh()}>
            De winkel is niet beschikbaar voor dit account.
          </Message>
        )}
      </DirectoryCheck>
    </Frame>
  );
}

export function StoreDetails({ id }: { id: string }) {
  return (
    <StoreLink id={id} title="Winkelgegevens">
      {(choice, choose) => <ReadProfile choice={choice} choose={choose} />}
    </StoreLink>
  );
}
function ReadProfile({ choice, choose }: { choice: Choice; choose?: () => void }) {
  const q = useQuery({
    queryKey: ["merchant", "profile", choice.scope],
    queryFn: () => readStore(supabase, choice.scope),
    gcTime: 0,
    retry: false,
  });
  const refresh = () => void q.refetch();
  if (q.isFetching || q.isPending) return <Message>Winkel controleren…</Message>;
  const shop = q.data;
  if (q.isError || !shop || !sameStore(choice.member, shop))
    return (
      <Message refresh={refresh}>
        De winkel kon niet worden gecontroleerd. Vernieuw de lijst met winkels.
      </Message>
    );
  return (
    <>
      <Updated at={q.dataUpdatedAt} refresh={refresh} />
      <article className={panel}>
        <div className="mb-5">
          <p className="text-sm text-slate-600">{choice.member.company_name}</p>
          <h2 className="text-2xl font-bold">{shop.display_name}</h2>
          <p className="text-sm text-slate-600">{shop.slug}</p>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            ["Status", status(shop.status)],
            ["Winkeltype", shop.is_primary ? "Hoofdwinkel" : "Extra winkel"],
            ["Land", shop.country_code],
            ["Standaardtaal", shop.default_locale],
            ["Valuta", shop.default_currency],
            ["Bijgewerkt (Amsterdam)", when(shop.updated_at)],
          ].map(([label, value]) => (
            <div className="rounded-xl bg-slate-100 p-3" key={label}>
              <dt className="text-sm text-slate-600">{label}</dt>
              <dd className="mt-1 font-bold">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            className={primary}
            to="/seller/stores/$storeId/listings"
            params={{ storeId: shop.id }}
          >
            Winkelaanbod bekijken
            <ArrowRight size={16} aria-hidden />
          </Link>
          {choose && (
            <Link
              to="/seller/manager"
              onClick={(e) => {
                if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && e.button === 0)
                  choose();
              }}
              className={action}
            >
              Werk in deze winkel
            </Link>
          )}
        </div>
      </article>
      <p className="text-sm text-slate-600">
        De winkelstatus zegt niets over de beschikbaarheid van een afzonderlijk aanbod. Je openbare
        accountnaam staat los van deze winkel.
      </p>
    </>
  );
}
