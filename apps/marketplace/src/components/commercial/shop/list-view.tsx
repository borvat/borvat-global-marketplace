import { useEffect, useMemo, useRef, useState } from "react";
import {
  Pencil,
  Plus,
  Trash2,
  ArrowRight,
  NotebookPen,
  Check,
  PlusCircle,
  ChevronRight,
  House,
} from "lucide-react";
import { useShop, cleanSearch, productLink } from "./shop-context";
import { LocalLink } from "./local-link";
import { useShopCopy, useShopText, useShopMoney, countryNames } from "./i18n";
import { ProductImage, QuantityStepper } from "./shop-parts";
import { ShopDialog } from "./shop-header";
import { ListEditor, ListNavigation } from "./list-editor";
import { ClearLists } from "./list-clear";
import { ListDownload, ListUpload } from "./list-transfer";
import { ListCost, ListComparison } from "./list-cost";
import {
  listItem,
  listLimit,
  type ListItem,
  type ShoppingList,
} from "../../../lib/commercial/shopping-lists";
import { listReview, currentChoices, budgetStatus } from "../../../lib/commercial/list-pricing";
import { listSaving, checkedListSaving } from "../../../lib/commercial/list-saving";
import { maxOrderable } from "../../../lib/commercial/shop-pricing";
import type { DemoOffer } from "../../../lib/commercial/demo-adapter";

function ListPicker({ active, choose }: { active?: string; choose: (id: string) => void }) {
  const {
      snapshot,
      route,
      shoppingLists: { lists },
    } = useShop(),
    copy = useShopCopy(),
    money = useShopMoney();
  return (
    <ul className="bv-list-picker">
      {lists.map((l) => {
        const match = l.country === route.country;
        const review = match ? listReview(snapshot, l.country, l.lines) : null;
        const diff = budgetStatus(l, review);
        const item = l.lines[0];
        return (
          <li key={l.id}>
            <button
              type="button"
              aria-pressed={l.id === active}
              onClick={() => choose(l.id)}
              data-testid="list-tab"
            >
              <span aria-hidden className="bv-list-mini">
                {item && snapshot.products.some((p) => p.id === item.productId) ? (
                  <ProductImage seed={item.productId} sku={item.skuId} title="" />
                ) : (
                  <NotebookPen size={26} />
                )}
              </span>
              <span>
                <strong>
                  <bdi>{l.name}</bdi>
                </strong>
                <small>
                  <bdi>{l.country}</bdi> · {l.lines.length}{" "}
                  {copy(l.lines.length === 1 ? "artikel" : "artikelen")}
                  {review && (
                    <>
                      {" "}
                      · <bdi>{money(review.standalone.total)}</bdi>
                    </>
                  )}
                </small>
                {diff !== null && diff >= 0 && (
                  <em>
                    <Check size={14} aria-hidden />
                    {copy("Binnen budget")}
                  </em>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
function ListLine({
  item,
  disabled,
  update,
}: {
  item: ListItem;
  disabled: boolean;
  update: (line: ListItem | null) => void;
}) {
  const { snapshot, route, link } = useShop(),
    t = useShopText(),
    copy = useShopCopy(),
    money = useShopMoney();
  const { product, selected, alternatives, available } = currentChoices(
    snapshot,
    route.country,
    item,
  );
  const title = product ? copy(product.title) : copy("Niet meer beschikbaar");
  const variant =
    selected && selected.variant !== "Voorbeeldvariant" ? copy(selected.variant) + " · " : "";
  const details = variant + t.perPack(item.packQuantity);
  const choose = (offer: DemoOffer) => update(listItem(offer, item.quantity));
  return (
    <li className="bv-list-row" data-testid="list-row" data-offer={item.offerId}>
      <span className="bv-list-row-image" aria-hidden>
        {product ? (
          <ProductImage seed={item.productId} sku={item.skuId} title="" />
        ) : (
          <NotebookPen />
        )}
      </span>
      <div className="bv-list-row-detail">
        <div>
          <h3>
            {selected ? (
              <LocalLink href={productLink(link, selected)} className="bv-link">
                {title}
              </LocalLink>
            ) : (
              title
            )}
          </h3>
          {selected && <bdi>{money(item.quantity * selected.priceCents)}</bdi>}
        </div>
        <p>{details}</p>
        {selected && (
          <p>
            {t.soldBy} · {copy(selected.sellerName)}
          </p>
        )}
        {!available && (
          <p role="status" className="text-destructive" data-testid="list-missing">
            {copy("Deze keuze is niet meer in dit aantal beschikbaar.")}
          </p>
        )}
        {!available &&
          alternatives.map((o) => (
            <button
              type="button"
              key={o.id}
              disabled={disabled}
              data-testid="list-replace"
              className="bv-link"
              onClick={() => choose(o)}
            >
              {copy("Kies")} {copy(o.sellerName)} · <bdi>{money(item.quantity * o.priceCents)}</bdi>{" "}
              {copy("Excl. bezorging")}
            </button>
          ))}
      </div>
      <div className="bv-list-actions">
        <QuantityStepper
          value={item.quantity}
          max={Math.max(item.quantity, maxOrderable(selected?.availabilityExample ?? 0))}
          disabled={disabled || !selected}
          label={t.quantity + " · " + title + " · " + details}
          id={"list-qty-" + item.offerId}
          onChange={(quantity) => update({ ...item, quantity })}
        />
        <button
          type="button"
          className="bv-link"
          data-testid="list-remove-line"
          onClick={() => update(null)}
          aria-label={t.remove + " · " + title + " · " + details}
          disabled={disabled}
        >
          <Trash2 size={16} aria-hidden />
          {t.remove}
        </button>
      </div>
    </li>
  );
}
// The router may remount the shop on a country change. Keep the chosen list in
// this tab's adapter only, never in the request URL or a cookie.
const selectedLists = new WeakMap<object, string>();
function ListDetail({ list, edit }: { list: ShoppingList; edit: () => void }) {
  const { snapshot, route, link, shoppingLists: store, adapter } = useShop(),
    copy = useShopCopy(),
    t = useShopText();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [text, setText] = useState("");
  const money = useShopMoney();
  const [previousTotal, setPreviousTotal] = useState<number | null>(null);
  const [added, setAdded] = useState<ShoppingList | null>(null);
  const [compare, setCompare] = useState<NonNullable<ReturnType<typeof listSaving>> | null>(null);
  const [remove, setRemove] = useState<ShoppingList | null>(null);
  const here = route.country === list.country;
  const review = useMemo(
    () => (here ? listReview(snapshot, list.country, list.lines) : null),
    [snapshot, list, here],
  );
  const saving = useMemo(
    () => (review ? listSaving(snapshot, list) : null),
    [review, list, snapshot],
  );
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const status = useRef<HTMLParagraphElement>(null);
  const run = async (action: () => Promise<unknown>, message = "", check = false) => {
    if (busy) return;
    setPreviousTotal(null);
    setError("");
    setText("");
    setBusy(true);
    try {
      if (check) await adapter.refresh?.();
      if (!live.current) return;
      const fresh = adapter.getSnapshot();
      if (check && (fresh.connectionError || fresh.operator))
        throw Error("Controleer de prijzen en voorraad opnieuw.");
      await action();
      setText(message);
    } catch (e) {
      setCompare(null);
      setError(e instanceof Error ? e.message : "Actie mislukt");
      requestAnimationFrame(() => status.current?.focus());
    } finally {
      setBusy(false);
    }
  };
  const add = () =>
    void run(
      async () => {
        if (!review?.key) return;
        const next = listReview(adapter.getSnapshot(), list.country, list.lines);
        if (review.after && next?.after && review.after.total !== next.after.total)
          setPreviousTotal(review.after.total);
        await store.withCurrent(list, () => {
          if (live.current) adapter.addShoppingList(list.country, list.lines, review.key!);
        });
        setAdded(list);
      },
      "",
      true,
    );
  const replace = (old: ListItem, next: ListItem | null) =>
    void run(
      () =>
        store.save(
          { ...list, lines: list.lines.flatMap((l) => (l === old ? (next ? [next] : []) : [l])) },
          list,
        ),
      next ? "Lijstje bijgewerkt." : "Artikel van je lijstje gehaald.",
    );
  const confirmSwitch = () =>
    void run(
      async () => {
        try {
          if (compare)
            await store.save(
              checkedListSaving(adapter.getSnapshot(), list, compare.plan.key),
              list,
            );
        } finally {
          setCompare(null);
        }
      },
      "Verkopers op je lijstje bijgewerkt.",
      true,
    );
  const button = (
    <LocalLink href={link("/discover", cleanSearch)} className="bv-link" data-testid="list-browse">
      <PlusCircle size={17} aria-hidden />
      {copy("Artikelen zoeken")}
    </LocalLink>
  );
  return (
    <div className="bv-list-detail" data-testid="list-detail" aria-busy={busy}>
      <header>
        <div>
          <span>{copy(countryNames[list.country])}</span>
          <h2 data-testid="list-heading">
            <bdi>{list.name}</bdi>
          </h2>
        </div>
        <div>
          <ListDownload list={list} disabled={busy} />
          <button
            type="button"
            className="bv-link"
            data-testid="list-edit"
            disabled={busy}
            onClick={edit}
          >
            <Pencil size={15} aria-hidden />
            {copy("Aanpassen")}
          </button>
          <button
            type="button"
            className="bv-link"
            data-testid="list-delete"
            disabled={busy}
            onClick={() => setRemove(list)}
          >
            <Trash2 size={15} aria-hidden />
            {t.remove}
          </button>
        </div>
      </header>
      <p
        role={error ? "alert" : "status"}
        tabIndex={-1}
        data-testid="list-status"
        ref={status}
        className={error ? "text-destructive" : ""}
      >
        {error || text ? copy(error || text) : ""}
        {error && previousTotal !== null && review?.after && (
          <span
            className="mt-1 block"
            data-testid="list-price-delta"
            data-before={previousTotal}
            data-after={review.after.total}
          >
            {copy(
              snapshot.cart.length
                ? "Er is niets toegevoegd. Totaal met je mandje"
                : "Er is niets toegevoegd. Totaal van je lijstje",
            )}{" "}
            <s>
              <bdi>{money(previousTotal)}</bdi>
            </s>{" "}
            <ArrowRight className="bv-forward inline" size={14} aria-hidden />{" "}
            <bdi>{money(review.after.total)}</bdi>
          </span>
        )}
      </p>
      {!here ? (
        <div className="bv-list-advice">
          <p>
            {copy(
              "Dit lijstje hoort bij een ander bezorgland. Kies dat land om de prijzen te controleren.",
            )}
          </p>
          <LocalLink
            data-testid="list-destination"
            onNavigate={() => selectedLists.set(adapter, list.id)}
            href={link("/discover", { ...cleanSearch, view: "lists", country: list.country })}
            className="brv-cta-quiet"
          >
            {copy(countryNames[list.country])}
            <ArrowRight size={17} className="bv-forward" aria-hidden />
          </LocalLink>
        </div>
      ) : !list.lines.length ? (
        <div className="bv-list-advice">
          <p>{copy("Open een artikel en kies ‘Op een lijstje zetten’ om deze lijst te vullen.")}</p>
          {button}
        </div>
      ) : (
        <div className="bv-list-content">
          <div>
            <ul>
              {list.lines.map((item) => (
                <ListLine
                  key={item.skuId}
                  item={item}
                  disabled={busy}
                  update={(v) => replace(item, v)}
                />
              ))}
            </ul>
            {button}
          </div>
          <ListCost
            list={list}
            review={review}
            saving={saving}
            busy={busy}
            add={add}
            added={added === list}
            change={() => setCompare(saving)}
            check={() => void run(async () => {}, "Prijs en voorraad gecontroleerd.", true)}
          />
        </div>
      )}
      {compare && (
        <ShopDialog title={copy("Goedkoper met dezelfde artikelen")} close={() => setCompare(null)}>
          <ListComparison list={list} saving={compare} />
          <div className="bv-list-buttons">
            <button
              className="brv-cta"
              disabled={busy}
              type="button"
              data-testid="list-confirm-switch"
              onClick={confirmSwitch}
            >
              {copy("Verkopers wijzigen")}
            </button>
            <button
              className="bv-link"
              disabled={busy}
              type="button"
              onClick={() => setCompare(null)}
            >
              {copy("Mijn keuze houden")}
            </button>
          </div>
        </ShopDialog>
      )}
      {remove && (
        <ShopDialog title={copy("Lijstje verwijderen?")} close={() => setRemove(null)}>
          <p>
            <bdi>{remove.name}</bdi>
          </p>
          <p>{copy("Je favorieten, mandje en bestellingen blijven bewaard.")}</p>
          <div className="bv-list-buttons">
            <button type="button" className="brv-cta-quiet" onClick={() => setRemove(null)}>
              {copy("Annuleren")}
            </button>
            <button
              type="button"
              className="bv-link"
              data-testid="list-delete-yes"
              disabled={busy}
              onClick={() => {
                setRemove(null);
                void run(() => store.remove(remove));
              }}
            >
              {t.remove}
            </button>
          </div>
        </ShopDialog>
      )}
    </div>
  );
}
export function ListView() {
  const { shoppingLists: store, route, link, adapter } = useShop(),
    copy = useShopCopy(),
    t = useShopText();
  const [active, setActive] = useState(() => selectedLists.get(adapter) ?? ""),
    [dialog, setDialog] = useState<ShoppingList | "new" | null>(null);
  const { lists } = store;
  useEffect(() => {
    selectedLists.delete(adapter);
  }, [adapter, route.country]);
  const selected =
    lists.find((l) => l.id === active) ??
    lists.find((l) => l.country === route.country) ??
    lists[0];
  const [checking, setChecking] = useState(!!adapter.refresh);
  useEffect(() => {
    let active = true;
    if (adapter.refresh)
      void adapter.refresh().finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [adapter]);
  const create = (
    <button
      type="button"
      data-testid="list-create"
      className="brv-cta"
      onClick={() => setDialog("new")}
    >
      <Plus size={18} aria-hidden />
      {copy("Nieuw lijstje")}
    </button>
  );
  return (
    <div className="bv-lists" data-testid="shopping-lists">
      <nav className="bv-crumbs" aria-label={copy("Kruimelpad")}>
        <LocalLink href={link("/")} aria-label={copy("Home")} className="bv-home-icon">
          <House size={17} />
        </LocalLink>
        <ChevronRight className="bv-forward" size={14} aria-hidden />
        {copy("Mijn lijstjes")}
      </nav>
      <ListNavigation />
      <header className="bv-list-heading">
        <div>
          <h1 tabIndex={-1}>{copy("Mijn lijstjes")}</h1>
          <p>
            {copy("Plan je aankopen en zie of alles binnen je budget past, inclusief bezorging.")}
          </p>
        </div>
        {store.status === "ready" && lists.length < listLimit && !checking && (
          <div className="bv-list-actions">
            <ListUpload key={route.country} saved={(l) => setActive(l.id)} />
            {selected && create}
          </div>
        )}
      </header>
      {checking || store.status === "loading" ? (
        <p role="status">{t.loading}</p>
      ) : (
        store.status === "ready" &&
        (selected ? (
          <div className="bv-list-grid">
            <ListPicker active={selected.id} choose={setActive} />
            <ListDetail
              key={selected.id + "-" + route.country}
              list={selected}
              edit={() => setDialog(selected)}
            />
          </div>
        ) : (
          <div className="bv-list-welcome">
            <div>
              <h2>{copy("Van één cadeau tot je hele uitzet")}</h2>
              <p>
                {copy(
                  "Geef je lijstje een naam, kies een budget en voeg artikelen toe op de productpagina.",
                )}
              </p>
              {create}
            </div>
            <span aria-hidden>
              <NotebookPen size={68} strokeWidth={1.6} />
            </span>
          </div>
        ))
      )}
      <ClearLists />
      {dialog && (
        <ListEditor
          editing={dialog === "new" ? undefined : dialog}
          close={() => setDialog(null)}
          saved={(l) => {
            setActive(l.id);
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}
