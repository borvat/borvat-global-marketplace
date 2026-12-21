// A read is useful only until its earliest known server boundary. The
// monotonic budget starts before identity checks and network transport.
// Never serialize the deadline or accept a reconstructed response.
type Start = { utc: number; elapsed: number };
export function startRead(): Start {
  return { utc: Date.now(), elapsed: performance.now() };
}
export function instant(value: string) {
  const ms = Date.parse(value);
  // PostgreSQL keeps a further three decimal places beyond Date.
  const part = value.match(/\.(\d{1,6})(?:Z|[+-]\d\d:\d\d)$/)?.[1] ?? "";
  return BigInt(ms) * 1000n + BigInt(part.padEnd(6, "0").slice(3));
}

function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

export function readWindow<T extends { observed: string; expires: string }>() {
  const limits = new WeakMap<T, Start>();
  function remaining(view: T) {
    const limit = limits.get(view);
    return limit ? Math.min(limit.utc - Date.now(), limit.elapsed - performance.now()) : 0;
  }
  function accept(view: T, start: Start) {
    const micros = instant(view.expires) - instant(view.observed);
    if (micros < 1000n || micros > 60_000_000n) return false;
    const duration = Math.min(Number(micros / 1000n), Date.parse(view.expires) - start.utc);
    if (!(duration > 0)) return false;
    limits.set(view, { utc: start.utc + duration, elapsed: start.elapsed + duration });
    freeze(view);
    return remaining(view) > 0;
  }
  return { remaining, accept };
}
