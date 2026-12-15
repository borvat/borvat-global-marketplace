type Quarter = { quarter: number; sales: number; amountCents: number };
export type YearSummary = {
  sales: number;
  amountCents: number;
  quarters: Quarter[];
  countBelow30: boolean;
  amountAtMost2000: boolean;
  goodsThresholdMet: boolean | null;
  otherExclusion: "unchecked" | "none-assumed" | "separate-example";
};
type Edition = { edition: 1 | 2; summary: YearSummary; digest: string };
export type YearCard = {
  seller: string;
  year: number;
  outlets: number;
  original: Edition;
  correction: Edition | null;
};

const reject = (): never => {
  throw new Error("INVALID_YEAR_EXAMPLE");
};
const int = (n: number) => Number.isSafeInteger(n) && n >= 0;

function checked(summary: YearSummary) {
  const { sales, amountCents, otherExclusion } = summary;
  const quarters = summary.quarters.map(({ quarter, sales, amountCents }, i) => {
    if (quarter !== i + 1 || !int(sales) || !int(amountCents)) reject();
    return { quarter, sales, amountCents };
  });
  if (
    quarters.length !== 4 ||
    !int(sales) ||
    !int(amountCents) ||
    sales !== quarters.reduce((n, q) => n + q.sales, 0) ||
    amountCents !== quarters.reduce((n, q) => n + q.amountCents, 0) ||
    !["unchecked", "none-assumed", "separate-example"].includes(otherExclusion)
  )
    reject();
  const countBelow30 = sales < 30,
    amountAtMost2000 = amountCents <= 200000;
  const goodsThresholdMet = sales > 0 ? countBelow30 && amountAtMost2000 : null;
  if (
    countBelow30 !== summary.countBelow30 ||
    amountAtMost2000 !== summary.amountAtMost2000 ||
    goodsThresholdMet !== summary.goodsThresholdMet
  )
    reject();
  return {
    sales,
    amountCents,
    quarters,
    countBelow30,
    amountAtMost2000,
    goodsThresholdMet,
    otherExclusion,
  };
}

async function fingerprint(body: object) {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  const value = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(value), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Rebuild the scoped training document before offering the download. A stale
 * response, extra fields or a correction pointing elsewhere stop the export. */
export async function yearJson(card: YearCard, edition: 1 | 2, file: unknown) {
  const { seller, year, outlets, original, correction } = card;
  if (
    !/^(demo-[ab]|sample-[cd])$/.test(seller) ||
    year !== 2025 ||
    !int(outlets) ||
    !outlets ||
    outlets > 25 ||
    original.edition !== 1
  )
    reject();
  const header = {
    schema: "borvat.example.goods-year.v1",
    purpose: "synthetic-threshold-training",
    submission: false,
    seller,
    year,
    timeZone: "Europe/Amsterdam",
    currency: "EUR",
    outlets,
  };
  const before = checked(original.summary);
  const first = { ...header, edition: 1, summary: before };
  if ((await fingerprint(first)) !== original.digest) reject();
  let expected: object = { ...first, digest: original.digest };
  if (edition === 2) {
    if (!correction || correction.edition !== 2) return reject();
    const after = checked(correction.summary);
    const changed = after.quarters.flatMap((q, i) => {
      const old = before.quarters[i];
      return q.sales === old.sales && q.amountCents === old.amountCents
        ? []
        : [{ before: old, after: q }];
    });
    if (!changed.length || before.otherExclusion !== after.otherExclusion) reject();
    const replacement = {
      ...header,
      edition: 2,
      replaces: original.digest,
      changed,
      summary: after,
    };
    if ((await fingerprint(replacement)) !== correction.digest) reject();
    expected = { ...replacement, digest: correction.digest };
  } else if (edition !== 1) reject();
  if (JSON.stringify(file) !== JSON.stringify(expected)) reject();
  return JSON.stringify(expected, null, 2) + "\n";
}
