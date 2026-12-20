/** Fixture sender for a private checkout. Only the receiver is handed to HTTP.
 * Nothing is loaded from disk, command line, URL parameters or the environment. */
import { createHmac, randomBytes } from "node:crypto";
import { testCarrier } from "../../../packages/commerce-server/test-carrier.mjs";

import { testReturnCarrier } from "../../../packages/commerce-server/test-return-carrier.mjs";

function localKeys(store) {
  return store.db
    .prepare("SELECT id AS seller,company FROM sellers WHERE state='approved'")
    .all()
    .map((row) => ({
      ...row,
      keyId: randomBytes(8).toString("hex"),
      key: randomBytes(32),
    }));
}

export function localCourier(store) {
  const keys = localKeys(store);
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

// Separate test keys, separate protocol. Only port leaves this process.
export function localReturnCourier(store) {
  const keys = localKeys(store);
  const { port, enroll } = testReturnCarrier(store, keys);
  function handIn(seller, ticket, occurredAt) {
    const { keyId, key } = keys.find((k) => k.seller === seller);
    const at = store.now();
    const event = randomBytes(16).toString("hex");
    const bytes = Buffer.from(
      JSON.stringify({ event, ticket, kind: "handIn", occurredAt }),
    );
    const mac = createHmac("sha256", key)
      .update([port.scope, keyId, at, ""].join("\n"))
      .update(bytes)
      .digest("hex");
    return port.receive(bytes, ["v1", keyId, at, mac].join("."));
  }
  return { port, enroll, handIn };
}
