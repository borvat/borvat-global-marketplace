import { useState } from "react";
import { isHeld, weeklyCSV } from "../../../packages/markets/hold-impact.mjs";
import {
  Badge,
  Button,
  Card,
  NavChoices,
  Row,
  State,
  TextMoney,
  download,
  useDesk,
} from "./ui.jsx";

function HoldLinks({ list, test }) {
  const { open } = useDesk();
  return (
    <div className="links" data-testid={test}>
      {list.map((c) => (
        <button
          type="button"
          key={c.id}
          onClick={() => open("ticket", { id: c.id })}
        >
          <span className="line">
            <bdi>{c.id}</bdi>
            <small>
              <bdi>{c.order}</bdi>
            </small>
          </span>
          <State name={c.status} />
          <TextMoney n={c.amountCents} />
        </button>
      ))}
    </div>
  );
}

export function HoldCard({ effect }) {
  const { t, date, summary } = useDesk();
  const active = summary.claims.filter((c) => isHeld(c.status));
  const history = summary.claims.filter((c) => !isHeld(c.status));
  return (
    <Card
      title={t("heldCents")}
      icon="returns"
      action={<Badge>{active.length}</Badge>}
    >
      {effect && summary.heldCents > 0 && (
        <div className="facts" data-testid="cash-holds">
          <h3>{t("holdWhere")}</h3>
          <Row label={date(summary.next)}>
            <span data-testid="cash-next-hold" data-cents={effect.nextCents}>
              <TextMoney n={effect.nextCents} />
            </span>
          </Row>
          {effect.laterCents > 0 && (
            <Row label={t("futureWeek")}>
              <TextMoney n={effect.laterCents} />
            </Row>
          )}
          {effect.uncoveredCents > 0 && (
            <Row label={t("holdUncovered")}>
              <TextMoney n={effect.uncoveredCents} />
            </Row>
          )}
          <small>{t("holdAlready")}</small>
        </div>
      )}
      {active.length ? (
        <HoldLinks list={active} test="cash-active" />
      ) : (
        <p>{t("holdNone")}</p>
      )}
      <small>{t("holdConditions")}</small>
      {history.length > 0 && (
        <details className="check-log" data-testid="cash-history">
          <summary>
            {t("holdPast")} · {history.length}
          </summary>
          <HoldLinks list={history} />
        </details>
      )}
    </Card>
  );
}

function WeekCalculation({ week }) {
  const { t, date } = useDesk();
  return (
    <div className="facts" data-testid="cash-view">
      <Row label={t("scheduledWeek")}>{date(week.due)}</Row>
      <Row label={t("gross")}>
        <TextMoney n={week.grossCents} />
      </Row>
      <Row label={t("commission")}>
        <TextMoney n={-week.feeCents || 0} />
      </Row>
      {week.priorCents > 0 && (
        <Row label={t("priorNet")}>
          <TextMoney n={-week.priorCents} />
        </Row>
      )}
      <Row label={t("heldCents")}>
        <span data-testid="cash-week-held" data-cents={week.heldCents}>
          <TextMoney n={-week.heldCents || 0} />
        </span>
      </Row>
      <Row label={t("remaining")} bold>
        <span data-testid="cash-week-left" data-cents={week.remainingCents}>
          <TextMoney n={week.remainingCents} />
        </span>
      </Row>
      {week.forecastDay && week.forecastDay !== week.due && (
        <small>
          {t("dueAgain")}{" "}
          <time dateTime={week.forecastDay}>{date(week.forecastDay)}</time>
        </small>
      )}
    </div>
  );
}

export function ReceiptCard({ effect }) {
  const { t, date, short, summary, open, shopInfo } = useDesk();
  const [bucket, setBucket] = useState("all");
  const week = effect?.weeks.find((w) => w.due === bucket);
  const seen = summary.deliveries.filter(
    (d) => bucket === "all" || bucket === d.due,
  );
  const csv = bucket === "all" && effect && weeklyCSV(summary);
  return (
    <Card
      title={t("receipts")}
      icon="shipping"
      data-testid="cash-receipts"
      action={
        csv ? (
          <Button
            icon="download"
            data-testid="cash-week-file"
            onClick={() =>
              download(
                `BORVAT-TEST-WEEKS-${shopInfo.tag}-${summary.date}.csv`,
                "\ufeff" + csv,
              )
            }
          >
            {t("weeklyFile")}
          </Button>
        ) : null
      }
    >
      {effect && <p>{t("weeklyHint")}</p>}
      <NavChoices
        name={t("week")}
        selected={bucket}
        change={setBucket}
        items={[
          ["all", t("all"), summary.deliveries.length],
          ...summary.weeks.map((w) => [
            w.due,
            short(w.from) + " – " + short(w.through),
            w.parcels,
          ]),
        ]}
      />
      {week && <WeekCalculation week={week} />}
      <table className="responsive">
        <thead>
          <tr>
            {[
              "order",
              "receipts",
              "scheduledWeek",
              "gross",
              "commission",
              "net",
            ].map((k) => (
              <th key={k}>{t(k)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {seen.map((row) => (
            <tr key={row.parcel}>
              <th scope="row">
                <Button
                  variant="link"
                  onClick={() => open("order", { id: row.order })}
                >
                  {row.order}
                </Button>
              </th>
              <td data-label={t("receipts")}>
                {row.receivedAt ? short(row.receivedAt) : t("waitingProof")}
              </td>
              <td data-label={t("scheduledWeek")}>
                {row.due ? date(row.due) : "—"}
              </td>
              <td data-label={t("gross")}>
                <TextMoney n={row.grossCents} />
              </td>
              <td data-label={t("commission")}>
                <TextMoney n={row.feeCents} />
              </td>
              <td data-label={t("net")}>
                <TextMoney n={row.grossCents - row.feeCents} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
