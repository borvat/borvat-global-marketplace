/** The disclosure cannot be replaced with campaign copy. */
const labels = {
  nl: "Gesponsord",
  de: "Gesponsert",
  fr: "Sponsorisé",
  en: "Sponsored",
  ar: "ممّول",
};
export function SponsoredLabel({ lang = "nl" }: { lang?: keyof typeof labels }) {
  return (
    <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-950">
      {labels[lang]}
    </span>
  );
}
