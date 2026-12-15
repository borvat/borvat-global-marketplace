import { useEffect, useRef, useState } from "react";
import { ArrowRight, Download, FileInput, FileCheck, X } from "lucide-react";
import type { ListItem, ShoppingList } from "../../../lib/commercial/shopping-lists";
import { listTransfer, readTransfer, transferPreview } from "../../../lib/commercial/list-transfer";
import { useShop } from "./shop-context";
import { useShopCopy, useShopMoney, useShopText, countryNames } from "./i18n";
import { ProductImage } from "./shop-parts";
import { ShopDialog } from "./shop-header";
import { ListEditor } from "./list-editor";

export function ListDownload({ list, disabled }: { list: ShoppingList; disabled: boolean }) {
  const { shoppingLists, snapshot } = useShop(),
    copy = useShopCopy();
  const [current, choose] = useState<ShoppingList | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const title = copy("Lijstje downloaden");
  if (!list.lines.length || snapshot.operator) return null;
  async function save() {
    if (busy || !current) return;
    setBusy(true);
    try {
      await shoppingLists.withCurrent(current, () => {
        const url = URL.createObjectURL(
          new Blob([listTransfer(current.lines)], { type: "application/json" }),
        );
        try {
          const a = document.createElement("a");
          a.download = "BORVAT-list.json";
          a.href = url;
          a.click();
        } finally {
          setTimeout(() => URL.revokeObjectURL(url), 2000);
        }
      });
      choose(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Actie mislukt");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="bv-link"
        type="button"
        data-testid="list-download"
        disabled={disabled}
        onClick={() => {
          setError("");
          choose(list);
        }}
      >
        <Download size={15} aria-hidden />
        {copy("Downloaden")}
      </button>
      {current && (
        <ShopDialog title={title} close={() => choose(null)}>
          <div className="bv-transfer">
            <div className="bv-transfer-info">
              <FileCheck size={26} aria-hidden />
              <div>
                <bdi>{current.name}</bdi>
                <p>
                  {copy(
                    "Alleen de artikelen, uitvoeringen, verpakkingen, aantallen en verkopers staan in het bestand.",
                  )}
                </p>
              </div>
            </div>
            <p>
              {copy(
                "De naam, je budget en je bezorgland blijven privé. Wie het bestand heeft, kan de artikelen zien.",
              )}
            </p>
            <p>
              {copy(
                "Open het JSON-bestand via Mijn lijstjes op je andere apparaat. Daar berekenen we de prijzen en bezorgkosten opnieuw.",
              )}
            </p>
            {error ? (
              <p role="alert">{copy(error)}</p>
            ) : (
              <button
                type="button"
                disabled={busy}
                className="brv-cta"
                data-testid="list-download-confirm"
                onClick={() => void save()}
              >
                <Download size={17} aria-hidden />
                {title} (.json)
              </button>
            )}
          </div>
        </ShopDialog>
      )}
    </>
  );
}

function FileReview({
  lines,
  remove,
  next,
}: {
  lines: ListItem[];
  remove: (l: ListItem) => void;
  next: () => void;
}) {
  const { snapshot, route } = useShop(),
    copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText();
  const { rows, ready, total, shipping } = transferPreview(snapshot, route.country, lines);
  return (
    <div className="bv-transfer" data-testid="file-preview">
      <strong>
        {copy("Bestemming")} · {copy(countryNames[route.country])}
      </strong>
      <ul>
        {rows.map(({ selected, product, available, item }, i) => {
          const title = product ? copy(product.title) : t.notFoundProduct;
          return (
            <li key={item.skuId}>
              {product && selected ? (
                <ProductImage seed={product.id} sku={selected.skuId} title="" />
              ) : (
                <span className="bv-transfer-number">{i + 1}</span>
              )}
              <div>
                <strong>
                  {item.quantity} × {title}
                </strong>
                {selected && (
                  <p>
                    {selected.variant !== "Voorbeeldvariant" && copy(selected.variant) + " · "}
                    {t.perPack(selected.packQuantity)} · {copy(selected.sellerName)}
                  </p>
                )}
                {available && selected ? (
                  <bdi>{money(selected.priceCents * item.quantity)}</bdi>
                ) : (
                  <p className="bv-transfer-unavailable" data-testid="file-unavailable">
                    {copy("Niet beschikbaar in deze uitvoering of dit aantal.")}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="bv-icon"
                data-testid="file-omit"
                onClick={() => remove(item)}
                aria-label={copy("Uit voorbeeld verwijderen") + " · " + (i + 1) + " · " + title}
              >
                <X size={17} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      {ready && total !== undefined && shipping !== undefined ? (
        <div role="status" className="bv-transfer-total">
          <p>
            <span>
              {t.shipping} · {t.standard}
            </span>
            <bdi>{shipping ? money(shipping) : t.free}</bdi>
          </p>
          <p>
            <strong>{t.total}</strong>
            <bdi data-testid="file-total" data-cents={total}>
              {money(total)}
            </bdi>
          </p>
        </div>
      ) : (
        <p role="status">
          {copy(
            rows.some((r) => !r.available)
              ? "Verwijder niet-beschikbare artikelen uit het voorbeeld om verder te gaan."
              : "Controleer de prijzen en voorraad opnieuw.",
          )}
        </p>
      )}
      <small>
        {copy(
          "Je maakt een nieuw lijstje. Je bestaande lijstjes en je mandje blijven zoals ze zijn.",
        )}
      </small>
      <button
        type="button"
        disabled={!ready}
        className="brv-cta"
        data-testid="file-next"
        onClick={next}
      >
        {copy("Kies een naam")}
        <ArrowRight aria-hidden size={17} className="bv-forward" />
      </button>
    </div>
  );
}

function ReadList({ close, edit }: { close: () => void; edit: (lines: ListItem[]) => void }) {
  const { adapter } = useShop(),
    copy = useShopCopy(),
    t = useShopText();
  const [lines, setLines] = useState<ListItem[]>([]);
  const [loading, reading] = useState(false);
  const [error, setError] = useState("");
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function open(file: File) {
    setError("");
    setLines([]);
    reading(true);
    try {
      const items = await readTransfer(file);
      if (!alive.current) return;
      // Only the usual catalogue refresh. Neither file nor selection is sent.
      await adapter.refresh?.();
      if (alive.current) setLines(items);
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : "Actie mislukt");
    } finally {
      if (alive.current) reading(false);
    }
  }
  return (
    <ShopDialog title={copy("Lijstje openen")} close={close}>
      <div className="bv-transfer" data-ready={lines.length > 0}>
        {lines.length === 0 && (
          <p>
            {copy(
              "Kies een BORVAT-lijstje (.json) van maximaal 64 kB. Het bestand blijft op dit apparaat.",
            )}
          </p>
        )}
        <label className="bv-transfer-file">
          <FileInput size={18} aria-hidden />
          {copy(lines.length ? "Ander bestand kiezen" : "Bestand kiezen")}
          <input
            data-testid="list-file"
            type="file"
            accept=".json,application/json"
            disabled={loading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void open(file);
            }}
          />
        </label>
        {error && (
          <p role="alert" data-testid="file-error">
            {copy(error)}
          </p>
        )}
        {loading ? (
          <p role="status">{t.loading}</p>
        ) : (
          lines.length > 0 && (
            <FileReview
              lines={lines}
              remove={(item) => setLines(lines.filter((l) => l.skuId !== item.skuId))}
              next={() => edit(lines)}
            />
          )
        )}
      </div>
    </ShopDialog>
  );
}

export function ListUpload({ saved }: { saved: (list: ShoppingList) => void }) {
  const copy = useShopCopy();
  const [step, start] = useState<null | "read" | ListItem[]>(null);
  const close = () => start(null);
  return (
    <>
      <button
        className="brv-cta-quiet"
        type="button"
        data-testid="list-upload"
        onClick={() => start("read")}
      >
        <FileInput size={17} aria-hidden />
        {copy("Lijstje openen")}
      </button>
      {step === "read" ? (
        <ReadList close={close} edit={start} />
      ) : (
        step && (
          <ListEditor
            collection={{ name: "", lines: step }}
            close={close}
            saved={(l) => {
              close();
              saved(l);
            }}
          />
        )
      )}
    </>
  );
}
