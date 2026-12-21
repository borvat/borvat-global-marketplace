import type { ApprovedOfferSnapshot } from "@/lib/reels/domain";
import type { VipChoice } from "@/lib/reels/generation";
import { useState } from "react";

/** The existing queue contract stores Arabic drafts. Keep this explicit and
 * separate from free, local previews in the launch languages. */
export function VipGenerateButton({
  offer,
  busy,
  onConfirm,
}: {
  offer: ApprovedOfferSnapshot;
  busy: boolean;
  onConfirm: (choice: VipChoice) => void;
}) {
  const [approved, set] = useState(false);
  if (!offer.imageUrl) return null;
  return (
    <section className="space-y-3 rounded-xl border p-4 text-sm">
      <h3 className="font-bold">VIP · Arabische versie</h3>
      <p>
        Deze opdracht gebruikt 3 video’s van het maandtegoed. BORVAT controleert de resultaten voor
        eventuele publicatie.
      </p>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={approved}
          onChange={(e) => set(e.target.checked)}
          disabled={busy}
        />
        Ik heb de rechten op het beeld en de tekst en kies voor drie Arabische concepten.
      </label>
      <button
        type="button"
        disabled={!approved || busy}
        onClick={() => {
          if (approved && !busy) onConfirm({ language: "ar", count: 3, rightsConsent: true });
        }}
        data-testid="vip-generate-reels"
        className="rounded-xl bg-brand px-4 py-3 font-bold text-brand-foreground disabled:opacity-50"
      >
        3 Arabische concepten aanvragen
      </button>
    </section>
  );
}
