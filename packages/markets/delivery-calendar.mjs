/** Indicative destination calendar for tests. Weekends and selected national
 * closures only. A carrier must supply any regional closures and binding dates.
 * Add civil dates, not elapsed 24-hour periods in a local zone. */
import { isCountry } from "./index.mjs";
import { deliveryMethod, deliveryProfile } from "./delivery-rates.mjs";

const zone = {
  NL: "Europe/Amsterdam",
  BE: "Europe/Brussels",
  DE: "Europe/Berlin",
  FR: "Europe/Paris",
};
const clocks = new Map();
const dayMs = 86_400_000;
const dayKey = (value) => new Date(value).toISOString().slice(0, 10);
const stamp = (year, month, day) => Date.UTC(year, month - 1, day);
const weekDay = (value) => new Date(value).getUTCDay();

// Gregorian Easter Sunday, Meeus/Jones/Butcher algorithm.
function easter(year) {
  const div = Math.floor;
  const a = year % 19,
    b = div(year / 100),
    c = year % 100,
    d = div(b / 4),
    e = b % 4,
    f = div((b + 8) / 25);
  const g = div((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30,
    i = div(c / 4),
    k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7,
    m = div((a + 11 * h + 22 * l) / 451),
    v = h + l - 7 * m + 114;
  return stamp(year, div(v / 31), (v % 31) + 1);
}
const closures = {
  NL: [],
  DE: [
    [5, 1],
    [10, 3],
  ],
  BE: [
    [5, 1],
    [7, 21],
    [8, 15],
    [11, 1],
    [11, 11],
  ],
  FR: [
    [5, 1],
    [5, 8],
    [7, 14],
    [8, 15],
    [11, 1],
    [11, 11],
  ],
};
function workingDay(day, country) {
  if (weekDay(day) % 6 === 0) return false;
  const year = new Date(day).getUTCFullYear();
  if (day === stamp(year, 1, 1) || day === stamp(year, 12, 25)) return false;
  if ((country === "NL" || country === "DE") && day === stamp(year, 12, 26))
    return false;
  if (closures[country].some(([m, d]) => day === stamp(year, m, d)))
    return false;
  if (country === "NL") {
    const kingsDay = stamp(year, 4, 27);
    if (
      day === (weekDay(kingsDay) === 0 ? kingsDay - dayMs : kingsDay) ||
      day === stamp(year, 5, 5)
    )
      return false;
  }
  const fromEaster = (day - easter(year)) / dayMs;
  return (
    ![1, 39, 50].includes(fromEaster) &&
    !(country === "DE" && fromEaster === -2)
  );
}
function advance(day, count, country) {
  while (count > 0) {
    day += dayMs;
    if (workingDay(day, country)) count--;
  }
  return day;
}
function civil(now, country) {
  if (
    !isCountry(country) ||
    !Number.isSafeInteger(now) ||
    now < 0 ||
    now >= Date.UTC(9999, 0, 1)
  )
    throw Error("INVALID_DELIVERY_DATE");
  if (!clocks.has(country))
    clocks.set(
      country,
      new Intl.DateTimeFormat("en-GB", {
        timeZone: zone[country],
        calendar: "gregory",
        numberingSystem: "latn",
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
      }),
    );
  const parts = Object.fromEntries(
    clocks
      .get(country)
      .formatToParts(now)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, Number(p.value)]),
  );
  return { day: stamp(parts.year, parts.month, parts.day), hour: parts.hour };
}
export function deliveryWindow(now, country, service, rate) {
  const rule = deliveryMethod(service, rate);
  const { day, hour } = civil(now, country);
  const dispatch =
    hour < deliveryProfile(rate).cutoffHour && workingDay(day, country)
      ? day
      : advance(day, 1, country);
  const earliest = advance(dispatch, rule.minDays, country);
  return {
    calendar: "destination-test-v1",
    quotedAt: now,
    dispatch: dayKey(dispatch),
    from: dayKey(earliest),
    to: dayKey(advance(earliest, rule.maxDays - rule.minDays, country)),
  };
}
export function validWindow(value, country, service, rate) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  try {
    const expected = deliveryWindow(value.quotedAt, country, service, rate);
    return (
      Object.keys(expected).length === Object.keys(value).length &&
      Object.keys(expected).every((k) => expected[k] === value[k])
    );
  } catch {
    return false;
  }
}
