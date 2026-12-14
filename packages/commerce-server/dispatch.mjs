/** Optional local WMS exercise. The buyer still pays for one seller order.
 * Every pick, pack and delivery must cover the same proportional set of packs.
 * Only the receiver can attest to the physical and document effects. */
import { isDeepStrictEqual as same } from "node:util";
import { fail } from "./commerce-errors.mjs";
export const DISPATCH_CONTRACT = "borvat-proportional-parcels-v1";
export const steps = ["pick", "pack", "ship"];
const conflict = () => fail("DISPATCH_CHANGED", 409);
const invalid = () => fail("INVALID_DISPATCH", 422);
const broken = () => fail("DISPATCH_EVIDENCE_INVALID", 502);
const integer = (x) => Number.isSafeInteger(x) && x > 0;
const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
export function bundleLimit(lines) {
  if (
    !Array.isArray(lines) ||
    !lines.length ||
    lines.length > 30 ||
    new Set(lines.map((l) => l.skuId)).size !== lines.length ||
    lines.some(
      (l) =>
        !integer(l.quantity) ||
        l.quantity > 10 ||
        !integer(l.packQuantity) ||
        !Number.isSafeInteger(l.quantity * l.packQuantity),
    )
  )
    return 0;
  return lines.reduce((units, l) => gcd(units, l.quantity), 0);
}

/** Balanced splits put one extra bundle in each of the first remainder
 * parcels. A pack can never be split into loose physical pieces. */
export function distribution(lines, parcels, parcel) {
  const total = bundleLimit(lines);
  if (
    !integer(parcels) ||
    parcels < 2 ||
    parcels > total ||
    !integer(parcel) ||
    parcel > parcels
  )
    invalid();
  const bundles =
    Math.floor(total / parcels) + Number(parcel <= total % parcels);
  return {
    parcels,
    parcel,
    bundles,
    packs: lines.map((l) => (l.quantity / total) * bundles),
  };
}
function assertedProof(mark, batch, operation) {
  if (
    !mark ||
    !same(mark.batch, batch) ||
    mark.step !== operation ||
    typeof mark.reference !== "string" ||
    !mark.reference.trim() ||
    mark.reference.length > 160
  )
    broken();
}
function history(lines, dispatch) {
  if (!dispatch) return { shipped: 0, step: "pick", parcel: 1 };
  const { parcels, batches } = dispatch;
  if (
    !integer(parcels) ||
    parcels < 2 ||
    parcels > bundleLimit(lines) ||
    !Array.isArray(batches) ||
    !batches.length ||
    batches.length > parcels
  )
    broken();
  const proof = new Set();
  let shipped = 0;
  for (const [i, row] of batches.entries()) {
    const batch = distribution(lines, parcels, i + 1);
    if (
      !row ||
      !row.pick ||
      Object.keys(row).some((k) => !steps.includes(k)) ||
      (row.ship && !row.pack) ||
      (i < batches.length - 1 && !row.ship)
    )
      broken();
    for (const op of steps) {
      if (!Object.hasOwn(row, op)) continue;
      assertedProof(row[op], batch, op);
      if (proof.has(row[op].reference)) broken();
      proof.add(row[op].reference);
    }
    if (row.ship) shipped++;
  }
  return {
    shipped,
    parcel: Math.min(parcels, shipped + 1),
    step:
      shipped === parcels
        ? null
        : batches.length === shipped
          ? "pick"
          : batches.at(-1).pack
            ? "ship"
            : "pack",
  };
}
export function parcelScope({
  receiver,
  action,
  externalKey,
  refs,
  payload,
  lines,
}) {
  const delivery = steps.includes(action),
    capable = receiver.dispatchContract === DISPATCH_CONTRACT;
  const requested =
    payload &&
    typeof payload === "object" &&
    (Object.hasOwn(payload, "parcels") || Object.hasOwn(payload, "parcel"));
  if (delivery && capable && externalKey !== action) invalid();
  if (!requested) {
    if (delivery && refs.dispatch) conflict();
    return null;
  }
  if (
    !delivery ||
    !capable ||
    externalKey !== action ||
    Object.keys(payload).sort().join(",") !== "parcel,parcels"
  )
    invalid();
  const batch = distribution(lines, payload.parcels, payload.parcel);
  if (refs.dispatch && batch.parcels !== refs.dispatch.parcels) conflict();
  return batch;
}
export function nextParcel(lines, refs, batch, action) {
  const current = history(lines, refs.dispatch);
  if (
    current.step !== action ||
    current.parcel !== batch.parcel ||
    (refs.dispatch && refs.dispatch.parcels !== batch.parcels) ||
    (!refs.dispatch && (refs.pick || refs.pack || refs.ship))
  )
    conflict();
}
export function transitionFor(batch, op) {
  if (op === "pick")
    return [batch.parcel === 1 ? "reserved" : "partially_shipped", "picked"];
  if (op === "pack") return ["picked", "packed"];
  return [
    "packed",
    batch.parcel === batch.parcels ? "shipped" : "partially_shipped",
  ];
}
/** Executed inside the order transaction after receiver I/O. Replaying the
 * pick of parcel one while parcel two is being packed is a read, never a write. */
export function applyParcel(current, refs, frozen, action, native) {
  const { lines, batch } = frozen;
  assertedProof(native, batch, action);
  const dispatch = refs.dispatch ?? { parcels: batch.parcels, batches: [] };
  const previous = dispatch.batches[batch.parcel - 1]?.[action];
  if (previous) {
    if (!same(previous, native)) broken();
    return false;
  }
  nextParcel(lines, refs, batch, action);
  if (current.state !== transitionFor(batch, action)[0]) conflict();
  const row = dispatch.batches[batch.parcel - 1] ?? {};
  row[action] = native;
  dispatch.batches[batch.parcel - 1] = row;
  const verified = history(lines, dispatch);
  refs.dispatch = dispatch;
  if (!verified.step) {
    // Expose the complete document set only after every delivery is confirmed.
    refs.pick = row.pick;
    refs.pack = row.pack;
    refs.ship = {
      ...row.ship,
      deliveries: dispatch.batches.map((b) => b.ship.reference),
    };
  }
  return true;
}
// Only render plans computed from this seller's frozen, ordered lines.
// The browser chooses a count. It never submits or recalculates a quantity.
function choices(lines, min, max = min) {
  const options = {};
  for (let count = min; count <= max; count++) {
    options[count] = Array.from(
      { length: count },
      (_, i) => distribution(lines, count, i + 1).packs,
    );
  }
  return { parcelPlans: options };
}

export function parcelSummary(store, orderId, part, lines, operator, payment) {
  const receiver = store.receivers[part.company];
  const dispatch = part.references.dispatch;
  if (receiver?.dispatchContract !== DISPATCH_CONTRACT && !dispatch) return {};
  const maximum = bundleLimit(lines);
  if (maximum < 2 && !dispatch) return {};
  if (dispatch) {
    const summary = history(lines, dispatch);
    const last = dispatch.batches.at(-1);
    if (summary.step === null) {
      if (
        !same(part.references.pick, last.pick) ||
        !same(part.references.pack, last.pack) ||
        !same(part.references.ship, {
          ...last.ship,
          deliveries: dispatch.batches.map((row) => row.ship.reference),
        })
      )
        broken();
    } else if (
      part.references.pick ||
      part.references.pack ||
      part.references.ship
    )
      broken();
    return {
      dispatch: { parcels: dispatch.parcels, ...summary },
      ...choices(lines, dispatch.parcels),
      ...(operator && {
        parcelDocuments: dispatch.batches.map((row) =>
          Object.fromEntries(
            Object.entries(row).map(([op, doc]) => [op, doc.reference]),
          ),
        ),
      }),
    };
  }
  if (!operator || part.state !== "reserved" || payment.status !== "succeeded")
    return {};
  // A lost first pick acknowledgement already fixes the mode. Keep the
  // original request recoverable even before the portion reflects the result.
  const first = store.db
    .prepare(
      "SELECT envelope FROM channel_commands WHERE company=? AND source='borvat-test' AND operation='pick' AND external_key=?",
    )
    .get(part.company, [orderId, part.sellerId, "pick"].join(":"));
  if (!first) return { parcelLimit: maximum, ...choices(lines, 2, maximum) };
  const batch = JSON.parse(first.envelope).payload.batch;
  if (!batch) return {};
  if (!same(batch, distribution(lines, batch.parcels, 1))) broken();
  return {
    dispatch: { parcels: batch.parcels, step: "pick", parcel: 1, shipped: 0 },
    ...choices(lines, batch.parcels),
  };
}
