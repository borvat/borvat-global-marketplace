import { useId, useRef, useState } from "react";
import { ShieldCheck, X, ExternalLink, Download } from "lucide-react";
import type { BuyerCountry, MarketLanguage } from "../../../../packages/markets/index.mjs";
import {
  isGaranEligible,
  LEGAL_GUARANTEE_NOTICE_NL,
  noticeFor,
  noticeImage,
  type NoticeLanguage,
  type ProducerGuaranteeEvidence,
} from "../lib/catalog/legal-guarantee";

declare const __BORVAT_INLINE__: Readonly<Record<string, string>>;

// An evidence ID submitted by a merchant cannot confer a public badge. Only a
// separately reviewed official label for this exact offer could be displayed.
// There are no approved producer label files in this release.
const approvedLabels: readonly {
  productId: string;
  offerId: string;
  country: BuyerCountry;
  reference: string;
  years: number;
  asset: string;
  alt: string;
}[] = [];

type Props = {
  country?: BuyerCountry;
  language?: MarketLanguage;
  productId?: string;
  offerId?: string;
  producerGuarantee?: ProducerGuaranteeEvidence | null;
};

const names = { nl: "Nederlands", de: "Deutsch", fr: "Français" };

export function LegalGuaranteeNotice({
  country = "NL",
  language = "nl",
  productId,
  offerId,
  producerGuarantee,
}: Props) {
  const copy = noticeFor(country, language);
  const title = language === "nl" ? LEGAL_GUARANTEE_NOTICE_NL.title : copy.title;
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useId();
  const [picked, setPicked] = useState<NoticeLanguage | null>(null);
  const [zoom, setZoom] = useState(false);
  const current = picked ?? copy.official;
  const file = noticeImage(current);
  const src = import.meta.env?.MODE === "portable" ? __BORVAT_INLINE__[file.path] : file.path;
  const label =
    isGaranEligible(producerGuarantee) &&
    approvedLabels.find(
      (item) =>
        item.productId === productId &&
        item.offerId === offerId &&
        item.country === country &&
        item.reference === producerGuarantee.evidenceReference &&
        item.years === producerGuarantee.durationYears,
    );
  return (
    <section
      lang={language}
      dir={language === "ar" ? "rtl" : "ltr"}
      aria-label={title}
      data-testid="legal-guarantee"
      className="my-3 min-w-0 rounded-xl border border-sky-200 bg-sky-50 px-3 py-3 text-start text-sm leading-normal text-slate-950"
    >
      <div className="flex items-start gap-2">
        <ShieldCheck className="h-5 w-5 shrink-0 text-sky-900" aria-hidden="true" />
        <div className="min-w-0">
          <h2 className="text-sm font-bold">{title}</h2>
          <p className="mt-1">{copy.body}</p>
          {copy.localNote && <p className="mt-1">{copy.localNote}</p>}
          <button
            type="button"
            ref={trigger}
            aria-haspopup="dialog"
            data-testid="legal-guarantee-open"
            className="mt-1 min-h-10 cursor-pointer text-start font-semibold text-sky-900 underline underline-offset-2"
            onClick={() => {
              setPicked(copy.official);
              setZoom(false);
              dialog.current?.showModal();
            }}
          >
            {copy.open}
          </button>
          {label && <img src={label.asset} alt={label.alt} />}
        </div>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        data-testid="legal-guarantee-dialog"
        className="m-auto max-h-[92dvh] w-[96vw] max-w-2xl overflow-y-auto rounded-xl bg-white p-0 text-start text-sm text-slate-950 shadow-xl backdrop:bg-slate-950/60"
        onClose={() => {
          setPicked(null);
          trigger.current?.focus();
        }}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2">
          <h2 className="text-base font-bold" id={heading}>
            {title}
          </h2>
          <button
            type="button"
            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full bg-slate-100"
            aria-label={copy.close}
            data-testid="legal-guarantee-close"
            onClick={() => dialog.current?.close()}
          >
            <X size={20} aria-hidden />
          </button>
        </div>
        {picked && (
          <div className="space-y-3 px-3 py-3">
            <div className="flex flex-wrap gap-1">
              {(["nl", "fr", "de"] as const).map((lang) => (
                <button
                  type="button"
                  key={lang}
                  className="min-h-10 cursor-pointer rounded-md border border-slate-400 px-2 font-semibold aria-pressed:bg-sky-900 aria-pressed:text-white"
                  lang={lang}
                  aria-pressed={lang === current}
                  onClick={() => {
                    setPicked(lang);
                    setZoom(false);
                  }}
                >
                  {names[lang]}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <a
                href={file.href}
                target="_blank"
                rel="noopener noreferrer"
                hrefLang={current}
                data-testid="legal-guarantee-europe"
                className="inline-flex min-h-10 items-center gap-1 font-bold text-sky-900 underline"
              >
                {copy.source}
                <ExternalLink size={16} aria-hidden />
              </a>
              <button
                type="button"
                className="min-h-10 cursor-pointer font-semibold text-sky-900 underline"
                data-testid="legal-guarantee-zoom"
                onClick={() => setZoom(!zoom)}
              >
                {zoom ? copy.fit : copy.zoom}
              </button>
            </div>
            <div dir="ltr" className="overflow-auto rounded-md border border-slate-200">
              <img
                key={current}
                data-testid="legal-guarantee-image"
                src={src}
                width={1654}
                height={2339}
                alt={file.alt}
                lang={current}
                className={zoom ? "block h-auto w-[940px] max-w-none" : "block h-auto w-full"}
              />
            </div>
            <a
              href={src}
              download={`BORVAT-EU-${current}.png`}
              className="inline-flex min-h-10 items-center gap-1 font-semibold text-sky-900 underline"
            >
              <Download size={16} aria-hidden />
              {copy.save}
            </a>
            <p>
              {copy.body} {copy.localNote}
            </p>
            <p>{copy.remedies}</p>
            <p>{copy.limits}</p>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="min-h-11 w-full cursor-pointer rounded-lg bg-sky-900 font-bold text-white"
            >
              {copy.close}
            </button>
          </div>
        )}
      </dialog>
    </section>
  );
}
