/** Every internal ad placement must carry this label; no unlabelled boost. */
export function SponsoredLabel() {
  return (
    <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium">
      Sponsored · ممول
    </span>
  );
}
