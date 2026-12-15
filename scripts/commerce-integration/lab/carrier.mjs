/** Fixture sender for a private checkout. Only the receiver is handed to HTTP.
 * Nothing is loaded from disk, command line, URL parameters or the environment. */
import { createHmac, randomBytes } from "node:crypto";
import { testCarrier } from "../../../packages/commerce-server/test-carrier.mjs";

export function localCourier(store) {
  const keys = store.db
    .prepare("SELECT id AS seller,company FROM sellers WHERE state='approved'")
    .all()
    .map((row) => ({
      ...row,
      keyId: randomBytes(8).toString("hex"),
      key: randomBytes(32),
    }));
  const carrier = testCarrier(store, keys);
  function send(seller, parcel, kind, occurredAt, corrects) {
    const { keyId, key } = keys.find((k) => k.seller === seller);
    const at = store.now();
    const event = randomBytes(16).toString("hex");
    const bytes = Buffer.from(
      JSON.stringify({ event, parcel, kind, occurredAt, corrects }),
    );
    const mac = createHmac("sha256", key)
      .update([carrier.scope, keyId, at, ""].join("\n"))
      .update(bytes)
      .digest("hex");
    const result = carrier.receive(bytes, ["v1", keyId, at, mac].join("."));
    return { event, parcel, ...result };
  }
  return { carrier, send };
}
