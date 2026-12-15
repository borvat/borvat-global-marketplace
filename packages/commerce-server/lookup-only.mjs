/** Administrative verification must never dispatch a commercial effect.
 * A receiver can confirm its original result, or the command stays unresolved. */
export function lookupOnly(receiver) {
  if (!receiver?.durableIdempotency || typeof receiver.lookup !== "function")
    throw Error("Verification needs a durable test receiver");
  return {
    mode: receiver.mode,
    durableIdempotency: true,
    async lookup(command) {
      const known = await receiver.lookup(command);
      return known?.kind === "found" ? known : { kind: "unknown" };
    },
    async execute() {
      throw Error("Read-only verification");
    },
  };
}
