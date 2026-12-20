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

## 20 December integration review

One simulated desk is scoped to a single store. The same confirmation can be reprinted without a new estimate. A different store, destination, quantity, selection or tier input cannot reuse it. A distinct return requires its own case ID. The default case covers the original single-return example. Weekly previews reject duplicates and unsafe amounts. The VAT rate remains an input to a simulation.

The shipping module now has two separate records. A generated label yields a non-posting estimate. Only a documented handover counts towards volume. `priorQuarterVolume` filters by legal company and shop, considers the earliest proof per parcel and uses a half-open Amsterdam calendar quarter. Cancelled, unused, self-shipped and returned parcels do not qualify. A missing or inconsistent handover proof goes to review. A late scan cannot overrule an earlier timely receipt. No event here establishes possession by the customer or starts the seller's payout week.

The Code 39 subset is for local order and simulation IDs. Printed pages load no third-party images. Sample artwork may be embedded as a small raster. No carrier service or routing information is encoded. Only the local, simulated adapter is allowed. All numbers remain study inputs, with no change to contractual prices or account balances.
