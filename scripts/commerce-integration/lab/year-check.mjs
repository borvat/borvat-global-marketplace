/** Four fictional suppliers. These dated activities are supplied for this
 * exercise only. They never read from, or write to, the order ledger. */
import { annualFiles } from "../../../packages/commerce-server/annual-goods.mjs";
import { fail } from "../../../packages/commerce-server/commerce-errors.mjs";

export function sampleYear() {
  const sellers = [
    {
      seller: "demo-a",
      shops: ["example-a-east", "example-a-west"],
      otherExclusion: "unchecked",
    },
    { seller: "demo-b", shops: ["example-b"], otherExclusion: "none-assumed" },
    { seller: "sample-c", shops: ["example-c"], otherExclusion: "unchecked" },
    {
      seller: "sample-d",
      shops: ["example-d"],
      otherExclusion: "separate-example",
    },
  ];
  const activities = [];
  for (const [i, count, total] of [
    [0, 29, 200000],
    [1, 30, 100],
    [2, 1, 200001],
    [3, 33, 250000],
  ]) {
    for (let n = 0; n < count; n++) {
      const { seller, shops } = sellers[i];
      activities.push({
        activity: seller + "-" + n,
        shop: shops[n % shops.length],
        at: new Date(
          Date.UTC(2025, n % 12, 1 + Math.floor(n / 12), 10),
        ).toISOString(),
        amountCents: Math.floor(total / count) + (n < total % count ? 1 : 0),
      });
    }
  }
  const edit = (id, delta) => {
    const { activity, shop, amountCents } = activities.find(
      (x) => x.activity === id,
    );
    return {
      activity,
      shop,
      priorCents: amountCents,
      amountCents: amountCents + delta,
      priorVersion: 1,
    };
  };
  return {
    year: 2025,
    sellers,
    activities,
    edits: [edit("demo-a-22", 1), edit("sample-c-0", -1)],
  };
}

export function yearReview(store) {
  const fixture = sampleYear();
  const files = new Map(
    fixture.sellers.map(({ seller }) => [seller, annualFiles(fixture, seller)]),
  );
  function scope(token) {
    const actor = store.require(token);
    if (actor.role === "admin" && !actor.seller) return [...files.keys()];
    if (actor.role !== "seller" || !["demo-a", "demo-b"].includes(actor.seller))
      return [];
    const approved = store.db
      .prepare(
        "SELECT 1 FROM sellers WHERE id=? AND company=? AND state='approved'",
      )
      .get(actor.seller, "company-" + actor.seller);
    return approved ? [actor.seller] : [];
  }
  return {
    scope: "isolated-year-check-v1",
    list(token) {
      return scope(token).map((seller) => {
        const { original, correction } = files.get(seller);
        const { year, outlets } = original;
        const snapshot = ({ edition, summary, digest }) => ({
          edition,
          summary,
          digest,
        });
        return {
          seller,
          year,
          outlets,
          original: snapshot(original),
          correction: correction ? snapshot(correction) : null,
        };
      });
    },
    read(token, body) {
      const allowed = scope(token);
      if (
        !body ||
        Object.keys(body).sort().join(",") !== "digest,edition,seller" ||
        typeof body.seller !== "string" ||
        ![1, 2].includes(body.edition) ||
        typeof body.digest !== "string"
      )
        fail("INVALID_ACTION_PAYLOAD", 422);
      if (!allowed.includes(body.seller)) fail("FORBIDDEN", 403);
      const filesForSeller = files.get(body.seller);
      const file =
        body.edition === 1
          ? filesForSeller.original
          : filesForSeller.correction;
      if (!file || file.digest !== body.digest)
        fail("YEAR_EXAMPLE_CHANGED", 409);
      return file;
    },
  };
}
