/** Bound signed display to the earlier of the issuer's UTC limit and
 * the elapsed budget. Start both counters before requesting media, so
 * transport, signing and rendering never buy additional viewing time. */
export type PlaybackTime = { utc: number; elapsed: number };
type Limit = { mediaValidUntil?: number; mediaElapsedUntil?: number };
export function playbackTime(): PlaybackTime {
  return { utc: Date.now(), elapsed: performance.now() };
}
export function clipDeadline(
  grant: { validUntil: number; lifetimeMs: number },
  start: PlaybackTime,
) {
  if (
    !Number.isSafeInteger(grant.validUntil) ||
    !Number.isSafeInteger(grant.lifetimeMs) ||
    grant.lifetimeMs < 1 ||
    grant.lifetimeMs > 3600000 ||
    !Number.isSafeInteger(start.utc) ||
    start.utc <= 0 ||
    !Number.isFinite(start.elapsed) ||
    start.elapsed < 0
  )
    return null;
  const period = Math.min(grant.lifetimeMs, grant.validUntil - start.utc);
  if (period <= 0) return null;
  return { mediaValidUntil: start.utc + period, mediaElapsedUntil: start.elapsed + period };
}
export function delayUntil(grant: Limit, now: PlaybackTime) {
  return Math.min(
    (grant.mediaValidUntil ?? 0) - now.utc,
    (grant.mediaElapsedUntil ?? 0) - now.elapsed,
  );
}
export function playable(grant: Limit, now: PlaybackTime) {
  return (
    Number.isFinite(grant.mediaValidUntil) &&
    Number.isFinite(grant.mediaElapsedUntil) &&
    delayUntil(grant, now) > 0
  );
}
