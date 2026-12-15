import { useState, type FormEvent } from "react";
import { Check, ListPlus, NotebookPen, Heart } from "lucide-react";
import { LocalLink } from "./local-link";
import { useShop, cleanSearch } from "./shop-context";
import { useShopCopy, useShopText, countryNames } from "./i18n";
import { ShopDialog } from "./shop-header";
import { ProductImage } from "./shop-parts";
import { ClearLists } from "./list-clear";
import { budgetAmount, giftBudget } from "../../../lib/commercial/gift-selection";
import {
  listItem,
  listName,
  addListItem,
  nameLimit,
  type ShoppingList,
} from "../../../lib/commercial/shopping-lists";
import type { DemoOffer } from "../../../lib/commercial/demo-adapter";

export function ListNavigation() {
  const { shoppingLists, preferences, route, link, snapshot } = useShop(),
    copy = useShopCopy();
  if (snapshot.operator) return null;
  return (
    <nav className="bv-list-nav" aria-label={copy("Bewaarde producten")}>
      <LocalLink
        href={link("/discover", { ...cleanSearch, view: "saved" })}
        aria-current={route.saved ? "page" : undefined}
        className="bv-list-tab"
      >
        <Heart size={17} aria-hidden />
        {copy("Favorieten")}
        <b>{preferences.saved.length}</b>
      </LocalLink>
      <LocalLink
        href={link("/discover", { ...cleanSearch, view: "lists" })}
        data-testid="saved-lists"
        aria-current={route.lists ? "page" : undefined}
        className="bv-list-tab"
      >
        <NotebookPen size={17} aria-hidden />
        {copy("Mijn lijstjes")}
        <b>{shoppingLists.lists.length}</b>
      </LocalLink>
    </nav>
  );
}
type Addition = { offer: DemoOffer; quantity: number };
export function ListEditor({
  editing,
  adding,
  collection,
  close,
  saved,
}: {
  editing?: ShoppingList;
  adding?: Addition;
  collection?: Pick<ShoppingList, "name" | "lines">;
  close: () => void;
  saved: (l: ShoppingList) => void;
}) {
  const { shoppingLists: store, route, snapshot } = useShop(),
    copy = useShopCopy(),
    t = useShopText();
  const [name, setName] = useState(editing?.name ?? collection?.name ?? "");
  const [budget, setBudget] = useState(
    editing?.budgetCents
      ? budgetAmount(editing.budgetCents, route.language === "en" ? "." : ",")
      : "",
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const country = editing?.country ?? route.country;
  const possible = adding ? store.lists.filter((l) => l.country === country) : [];
  const [selected, setSelected] = useState<ShoppingList | undefined>(possible[0]);
  const title = adding
    ? copy("Op een lijstje zetten")
    : copy(editing ? "Lijstje aanpassen" : "Nieuw lijstje");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    const label = listName.safeParse(name);
    const budgetCents = budget.trim() ? giftBudget(budget) : null;
    if (!selected) {
      if (!label.success) {
        setError("Geef je lijstje een korte naam.");
        return;
      }
      if (budget.trim() && !budgetCents) {
        setError("Vul je budget in met maximaal twee decimalen.");
        return;
      }
    }
    setBusy(true);
    try {
      const draft: ShoppingList = selected ?? {
        id: editing?.id ?? crypto.randomUUID(),
        name: label.data ?? "",
        budgetCents,
        country,
        lines: editing?.lines ?? collection?.lines ?? [],
      };
      const next = adding ? addListItem(draft, listItem(adding.offer, adding.quantity)) : draft;
      await store.save(next, selected ?? editing);
      saved(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Actie mislukt");
    } finally {
      setBusy(false);
    }
  };
  const product = snapshot.products.find((p) => p.id === adding?.offer.productId);
  const already = adding && selected?.lines.some((l) => l.skuId === adding.offer.skuId);
  return (
    <ShopDialog title={title} close={close}>
      {store.status === "ready" ? (
        <form className="bv-list-editor" autoComplete="off" onSubmit={(e) => void submit(e)}>
          {collection && (
            <details open={collection.lines.length <= 4}>
              <summary className="mb-1.5 cursor-pointer font-bold text-primary">
                {copy("Je selectie")} <bdi>({collection.lines.length})</bdi>
              </summary>
              <ul className="bv-studio-save-items">
                {collection.lines.map((l) => (
                  <li key={l.skuId}>
                    {l.quantity} ×{" "}
                    {copy(
                      snapshot.products.find((p) => p.id === l.productId)?.title ?? l.productId,
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {adding && product && (
            <div className="bv-list-pick">
              <ProductImage seed={product.id} title="" sku={adding.offer.skuId} />
              <div>
                <strong>
                  {adding.quantity} × {copy(product.title)}
                </strong>
                <p>
                  {adding.offer.variant !== "Voorbeeldvariant" &&
                    copy(adding.offer.variant) + " · "}
                  {t.perPack(adding.offer.packQuantity)}
                </p>
                <p>{copy(adding.offer.sellerName)}</p>
              </div>
            </div>
          )}
          {possible.length > 0 && (
            <label>
              {copy("Kies een lijstje")}
              <select
                value={selected?.id ?? ""}
                onChange={(e) => {
                  setSelected(possible.find((l) => l.id === e.target.value));
                  setError("");
                }}
                data-testid="list-select"
              >
                {possible.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
                <option value="">{copy("Nieuw lijstje")}</option>
              </select>
            </label>
          )}
          {!selected && (
            <>
              <label>
                {copy("Naam van je lijstje")}
                <input
                  type="text"
                  dir="auto"
                  data-testid="list-name"
                  autoComplete="off"
                  maxLength={nameLimit}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={copy("Bijvoorbeeld weekendje weg")}
                />
              </label>
              <p className="bv-list-hint">
                {copy("Gebruik geen persoonlijke gegevens in de naam.")}
              </p>
              <label>
                {copy("Budget inclusief bezorging (optioneel)")}
                <span className="bv-list-euro">
                  <span>€</span>
                  <input
                    type="text"
                    data-testid="list-budget"
                    dir="ltr"
                    inputMode="decimal"
                    maxLength={12}
                    autoComplete="off"
                    placeholder={copy("Geen limiet")}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                  />
                </span>
              </label>
            </>
          )}
          <p>
            {copy("Bestemming")} · <strong>{copy(countryNames[country])}</strong>
          </p>
          <p className="bv-list-hint">
            {copy(
              "Lijstjes en budgetten blijven in deze browser. Iedereen die dit profiel gebruikt, kan ze zien.",
            )}
          </p>
          {already && <p role="status">{copy("Deze variant staat al op dit lijstje.")}</p>}
          {error && (
            <p role="alert" data-testid="list-input-error" className="text-destructive">
              {copy(error)}
            </p>
          )}
          {error === "Je lijstjes zijn gewijzigd. Controleer de nieuwe versie." ? (
            <button
              className="brv-cta"
              type="button"
              onClick={close}
              data-testid="list-review-latest"
            >
              {copy("Sluiten en opnieuw bekijken")}
            </button>
          ) : (
            <button
              className="brv-cta"
              disabled={busy || !!already}
              type="submit"
              data-testid="list-save"
            >
              {copy(adding ? "Op lijstje zetten" : "Lijstje bewaren")}
            </button>
          )}
        </form>
      ) : (
        <ClearLists />
      )}
    </ShopDialog>
  );
}

export function SaveToList({ offer, quantity }: Addition) {
  const { shoppingLists: store, snapshot, link } = useShop(),
    copy = useShopCopy();
  const [show, setShow] = useState(false),
    [recent, setRecent] = useState("");
  if (snapshot.operator) return null;
  const previous = store.lists.find(
    (l) => l.id === recent && l.lines.some((item) => item.offerId === offer.id),
  );
  return (
    <div className="bv-list-product">
      <button
        className="bv-link"
        type="button"
        data-testid="product-list"
        disabled={store.status === "loading"}
        onClick={() => setShow(true)}
        aria-haspopup="dialog"
      >
        <ListPlus size={19} aria-hidden />
        {copy("Op een lijstje zetten")}
      </button>
      {previous && (
        <div role="status" className="bv-list-saved">
          <Check size={18} aria-hidden />
          <bdi>{previous.name}</bdi>
          <LocalLink
            href={link("/discover", { ...cleanSearch, view: "lists" })}
            data-testid="view-lists"
            className="bv-link"
          >
            {copy("Bekijk je lijstjes")}
          </LocalLink>
        </div>
      )}
      {show && (
        <ListEditor
          adding={{ offer, quantity }}
          close={() => setShow(false)}
          saved={(l) => {
            setRecent(l.id);
            setShow(false);
          }}
        />
      )}
    </div>
  );
}
