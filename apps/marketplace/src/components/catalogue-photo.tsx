import { useStoreMarket } from "@/hooks/use-store-market";
import { photoLabels } from "@/lib/catalog/store-photo";
import { useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Expand, ImageOff, X, ZoomIn, ZoomOut } from "lucide-react";
import { useListingPhoto } from "@/hooks/use-listing-photo";
import { cataloguePhotos } from "@/lib/catalog/product-photos";

export function ProductThumbnail({
  src,
  seller,
  small = false,
}: {
  src: string | null;
  seller?: string | null;
  small?: boolean;
}) {
  const market = useStoreMarket(),
    ui = photoLabels[market.language];

  const { url, waiting, target } = useListingPhoto(src, seller, true);
  const [failed, fail] = useState<string | null>(null);
  return (
    <span
      ref={target}
      aria-hidden="true"
      className={
        small
          ? "flex size-20 shrink-0 items-center justify-center rounded-lg bg-muted"
          : "flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-muted"
      }
    >
      {url && failed !== url ? (
        <img
          src={url}
          alt=""
          className="size-full object-contain transition-transform group-hover:scale-105"
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => fail(url)}
        />
      ) : (
        <span className="flex flex-col items-center gap-1 px-2 text-center text-xs text-muted-foreground">
          <ImageOff className="size-5" />
          {!small && (waiting ? ui.loading : ui.noPhoto)}
        </span>
      )}
    </span>
  );
}

const action =
  "flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border bg-white text-brand hover:bg-muted";
export function ProductGallery({
  primary,
  seller,
  gallery,
  title,
}: {
  primary: string | null;
  seller?: string | null;
  gallery?: string[];
  title: string;
}) {
  const market = useStoreMarket(),
    ui = photoLabels[market.language];

  const [broken, reject] = useState<string[]>([]);
  const [choice, choose] = useState<string | null>(null);
  const [zoom, enlarge] = useState(false);
  const [expanded, show] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null),
    modal = useRef<HTMLDialogElement>(null),
    stage = useRef<HTMLDivElement>(null);
  const label = useId();
  const photo = useListingPhoto(primary, seller);
  const extra = cataloguePhotos(null, gallery);
  const list = [...new Set(photo.url ? [photo.url, ...extra] : extra)]
    .slice(0, 12)
    .filter((url) => !broken.includes(url));
  const count = list.length;
  const index = choice === null ? 0 : Math.max(0, list.indexOf(choice));
  const src = list[index];
  const position = `${index + 1} ${ui.of} ${count}`;
  function select(url: string) {
    choose(url);
    enlarge(false);
    stage.current?.scrollTo(0, 0);
  }
  function move(step: number) {
    if (count > 1) select(list[(index + step + count) % count]);
  }
  function unavailable(url: string) {
    reject((old) => (old.includes(url) ? old : [...old, url]));
    enlarge(false);
    if (count === 1) modal.current?.close();
  }
  if (!src && photo.waiting)
    return (
      <p role="status" className="p-5">
        {ui.loadingPhoto}
      </p>
    );
  if (!src)
    return (
      <div
        data-testid="listing-photo-missing"
        className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-muted px-4 py-5 text-sm text-muted-foreground md:aspect-square md:flex-col"
      >
        <ImageOff className="size-5 md:size-10" aria-hidden />
        {ui.missing}
      </div>
    );
  return (
    <section aria-label={ui.photos} className="min-w-0 space-y-3">
      <button
        type="button"
        ref={trigger}
        aria-haspopup="dialog"
        aria-label={`${ui.enlarge} ${position}`}
        className="relative flex aspect-[5/4] max-h-[34dvh] w-full cursor-zoom-in items-center justify-center overflow-hidden rounded-2xl border border-border bg-white p-2 md:aspect-square md:max-h-[64dvh]"
        onClick={() => {
          show(true);
          modal.current?.showModal();
        }}
      >
        <img
          key={src}
          data-testid="listing-photo"
          src={src}
          alt={title}
          referrerPolicy="no-referrer"
          fetchPriority="high"
          className="size-full object-contain"
          onError={() => unavailable(src)}
        />
        <span
          aria-hidden
          className="absolute bottom-3 end-3 rounded-xl border border-border bg-white p-2 text-brand shadow-sm"
        >
          <Expand className="size-5" />
        </span>
      </button>
      {count > 1 && (
        <div className="flex gap-2 overflow-auto py-1 px-0.5">
          {list.map((url, i) => (
            <button
              type="button"
              key={url}
              aria-label={`${ui.show} ${i + 1} ${ui.of} ${count}`}
              aria-pressed={i === index}
              className="size-14 shrink-0 rounded-xl border-2 border-border bg-white p-1 aria-pressed:border-brand sm:size-16"
              onClick={() => select(url)}
            >
              <img
                src={url}
                alt=""
                referrerPolicy="no-referrer"
                loading="lazy"
                className="size-full rounded-lg object-contain"
                onError={() => unavailable(url)}
              />
            </button>
          ))}
        </div>
      )}
      <dialog
        className="m-auto w-[96vw] max-w-5xl rounded-2xl border-0 bg-white p-0 text-foreground shadow-xl backdrop:bg-slate-950/70"
        aria-labelledby={label}
        ref={modal}
        onKeyDown={(e) => {
          if (zoom && e.target === stage.current) return;
          if (e.key === "ArrowLeft") move(market.language === "ar" ? 1 : -1);
          else if (e.key === "ArrowRight") move(market.language === "ar" ? -1 : 1);
        }}
        onClose={() => {
          enlarge(false);
          show(false);
          trigger.current?.focus();
        }}
      >
        <div className="flex items-center justify-between gap-3 p-3">
          <h2 id={label} className="truncate font-bold">
            {title}
          </h2>
          <button className={action} aria-label={ui.close} onClick={() => modal.current?.close()}>
            <X aria-hidden className="size-5" />
          </button>
        </div>
        <div
          ref={stage}
          role="region"
          aria-label={ui.photo}
          tabIndex={zoom ? 0 : -1}
          className="h-[min(60dvh,44rem)] overflow-auto bg-muted"
        >
          {expanded && (
            <img
              alt={title}
              src={src}
              referrerPolicy="no-referrer"
              className={
                zoom ? "h-[200%] w-[200%] max-w-none object-contain" : "size-full object-contain"
              }
              onError={() => unavailable(src)}
            />
          )}
        </div>
        <div className="flex items-center justify-center gap-3 p-3">
          {count > 1 && (
            <button className={action} aria-label={ui.previous} onClick={() => move(-1)}>
              <ChevronLeft aria-hidden className="size-5 rtl:rotate-180" />
            </button>
          )}
          <span role="status" className="min-w-14 text-center text-sm tabular-nums">
            {position}
          </span>
          {count > 1 && (
            <button className={action} aria-label={ui.next} onClick={() => move(1)}>
              <ChevronRight aria-hidden className="size-5 rtl:rotate-180" />
            </button>
          )}
          <button
            className={action}
            aria-label={zoom ? ui.zoomOut : ui.zoomIn}
            onClick={() => enlarge(!zoom)}
          >
            {zoom ? (
              <ZoomOut aria-hidden className="size-5" />
            ) : (
              <ZoomIn aria-hidden className="size-5" />
            )}
          </button>
        </div>
      </dialog>
    </section>
  );
}
