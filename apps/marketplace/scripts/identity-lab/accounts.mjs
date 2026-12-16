/** A synthetic account directory. Demo proofs represent an already
 * authenticated original sign-in, never a self-asserted email claim. */
import { ephemeral, invalid, random, tokenShape } from "./sign-in.mjs";
const original = (account) => account === "mail" || account === "google";
export function accounts(now = Date.now) {
  const sessions = ephemeral(now),
    bindings = new Map();
  function find(profile) {
    for (const [identity, buyer] of bindings) if (buyer === profile) return identity;
  }
  function issue(fields) {
    const cookie = random(),
      data = { ...fields, csrf: random() };
    sessions.add(cookie, data, 30 * 60 * 1000);
    return cookie;
  }
  function fresh(cookie) {
    const s = sessions.take(cookie);
    if (!s) invalid();
    return s;
  }
  function requirePending(s) {
    if (!s.pending || s.deadline <= now() || bindings.has(s.pending)) invalid();
  }
  function requireProof(s) {
    if (!original(s.buyer) || !s.proof || s.proof <= now() || s.verifiedBuyer !== s.buyer)
      invalid();
  }
  function revoke(buyer) {
    sessions.revoke(
      (other) => other.buyer === buyer || (other.pending && other.pending === find(buyer)),
    );
  }
  return {
    // Server-only identity for another local fixture; never sent to the browser.
    verifiedProfile(cookie) {
      const s = sessions.read(cookie);
      return s?.buyer && !s.pending && !s.waiting ? s.buyer : null;
    },
    guest(context) {
      return issue({ context, buyer: null });
    },
    inspect(cookie) {
      const s = sessions.read(cookie);
      if (!s) return null;
      if (s.pending && s.deadline <= now()) {
        delete s.pending;
        delete s.proof;
        s.notice = "expired";
      }
      const linked = !!s.buyer && !!find(s.buyer);
      return {
        buyer: s.buyer ? (original(s.buyer) ? s.buyer : "new") : null,
        via: s.via ?? null,
        linked,
        context: s.context,
        csrf: s.csrf,
        pending: !!s.pending && s.deadline > now(),
        proof: s.proof > now() && s.verifiedBuyer === s.buyer,
        waiting: !!s.waiting,
        notice: s.notice ?? null,
      };
    },
    // The test buttons stand in for the existing email/Google proof.
    original(cookie, method) {
      const s = fresh(cookie);
      if (!original(method) || s.buyer || s.pending || s.waiting) invalid();
      return issue({ context: s.context, buyer: method, via: method });
    },
    start(cookie) {
      const s = fresh(cookie);
      if (s.waiting || s.pending || (s.buyer && (!original(s.buyer) || find(s.buyer)))) invalid();
      return issue({ context: s.context, buyer: s.buyer, via: s.via, waiting: true });
    },
    finish(cookie, identity) {
      const s = fresh(cookie);
      if (!s.waiting) invalid();
      const prior = { context: s.context, buyer: s.buyer, via: s.via };
      if (identity === null) return issue({ ...prior, notice: "cancelled" });
      if (!tokenShape(identity)) invalid();
      const found = bindings.get(identity);
      if (found) {
        if (s.buyer && s.buyer !== found) return issue({ ...prior, notice: "conflict" });
        return issue({ context: s.context, buyer: found, via: "assistant" });
      }
      return issue({ ...prior, pending: identity, deadline: now() + 180000 });
    },
    create(cookie) {
      const s = fresh(cookie);
      requirePending(s);
      if (s.buyer) invalid();
      const buyer = random();
      bindings.set(s.pending, buyer);
      return issue({ context: s.context, buyer, via: "assistant" });
    },
    prove(cookie, method) {
      const s = fresh(cookie);
      if (s.waiting || !original(method) || (s.buyer && s.buyer !== method)) invalid();
      if (s.pending) requirePending(s);
      else if (!s.buyer || !find(s.buyer)) invalid();
      if (s.pending && find(method))
        return issue({ context: s.context, buyer: s.buyer, via: s.via, notice: "conflict" });
      return issue({
        ...s,
        buyer: method,
        via: method,
        verifiedBuyer: method,
        proof: now() + 60000,
      });
    },
    link(cookie) {
      const s = fresh(cookie);
      requirePending(s);
      requireProof(s);
      if (find(s.buyer)) invalid();
      bindings.set(s.pending, s.buyer);
      return issue({ context: s.context, buyer: s.buyer, via: s.buyer, notice: "linked" });
    },
    unlink(cookie) {
      const s = fresh(cookie);
      requireProof(s);
      const identity = find(s.buyer);
      if (s.pending || !identity) invalid();
      revoke(s.buyer);
      bindings.delete(identity);
      return issue({ context: s.context, buyer: s.buyer, via: s.buyer, notice: "unlinked" });
    },
    cancel(cookie) {
      const s = fresh(cookie);
      return issue({ context: s.context, buyer: s.buyer, via: s.via, notice: "cancelled" });
    },
    signOut(cookie) {
      const s = fresh(cookie);
      return issue({ context: s.context, buyer: null, notice: "signedOut" });
    },
    move(cookie, context) {
      const s = sessions.read(cookie);
      if (!s) return this.guest(context);
      if (s.waiting || s.pending) return cookie;
      const before = s.context;
      if (
        before.country === context.country &&
        before.language === context.language &&
        before.destination === context.destination
      )
        return cookie;
      return issue({ ...fresh(cookie), context });
    },
    forget(cookie) {
      sessions.take(cookie);
    },
  };
}
