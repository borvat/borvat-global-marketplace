# BORVAT shipping section — isolated simulation

Status: Draft simulation only. No real carrier account, Sendcloud key, label
purchase, payment, publish, merge or production effect.

Implemented in `apps/marketplace/src/lib/shipping/domain.ts`:

- Three seller options: BORVAT warehouse pack & ship; BORVAT-arranged shipping
  from the seller; seller self-ship with delivery days per buyer country.
- Single and bulk order confirmation. BORVAT paths require label-only or
  label + packing list. Self-ship requires carrier + tracking number and has
  no BORVAT label or fee.
- Simulated label with BORVAT wordmark (only V red), seller store logo/name,
  sender from store registration, tracking number and barcode.
- Packing list with BORVAT and store logos, contents, quantities, product
  image, order number and barcode.
- Idempotent confirmation/reprint: same label, same tracking, one charge.
- Quarterly tiers from previous calendar quarter parcels:
  0–3000 contract + €1.50; 3001–5999 + €0.90; 6000+ + €0.30, all ex VAT.
  Seller sees tier price only, never contract price or margin.
- Tier counting only actual BORVAT-handed parcels once (acceptance scan or
  accepted dropoff receipt); cancelled/unused labels, returns and self-ship
  do not count.
- Weekly invoice with payout: separate ex-VAT lines, VAT on invoice total.
- Delay responsibility split at first carrier acceptance scan, with dropoff
  receipt as alternative evidence when the carrier scans late.
- Returns and loss/damage follow the label issuer; compensation basis is
  purchase value, not selling price.
- `CarrierAdapter` interface with deterministic `FakeSendcloudAdapter`
  (no network, no keys). Netherlands one-carrier trial shape; service-point
  map and optional insurance deferred to phase two.

Still unproven / separate approval required: real Sendcloud contract and
prices, sender/VAT legal wording, carrier claim deadlines in seller guide,
real label purchase, webhook tracking, and any activation.
