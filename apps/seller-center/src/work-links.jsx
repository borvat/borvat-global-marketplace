import { useDesk, Blank, Button, Icon } from "./ui.jsx";
import { shopDay } from "../../../packages/markets/settlement.mjs";

export function PackAlert({ menu = false }) {
  const { t, plan, go } = useDesk();
  if (!plan.alerts) return null;
  return (
    <Button
      variant="danger"
      icon="warning"
      tail
      data-testid={menu ? "menu-alert" : "return-alert"}
      data-cases={plan.alerts}
      onClick={() => go("returns", { key: "packAlerts" })}
    >
      {t("packAlerts")} ({plan.alerts}) · {t("isolatePack")}
    </Button>
  );
}
function navigate({ open, go }, { kind, ref, label }, direct) {
  switch (kind) {
    case "orders":
      return go("orders", {
        key: label === "openOrders" ? "pending" : "today",
        tab: "all",
      });
    case "support":
      return direct
        ? open("message", { id: ref })
        : go("support", { key: "waitingSeller" });
    case "pendingChecks":
    case "inspection":
      return direct
        ? open("ticket", { id: ref })
        : go("returns", {
            key: kind === "inspection" ? "received" : "pendingChecks",
          });
    case "invoices":
      return direct
        ? open("issue", { id: ref })
        : go("invoices", { tab: "newRequests" });
    case "products":
      return direct
        ? open("offer", { id: ref })
        : go("products", { key: "lowStock" });
    case "register":
    case "finance":
      return go(kind);
  }
}
function Context({ task, compact = false }) {
  const { s, t, when, time } = useDesk();
  const { ref, at, free, late, kind } = task;
  const stamp =
    at && compact && shopDay(at) === shopDay(s.at) ? time(at) : at && when(at);
  return (
    <>
      {ref && kind !== "orders" && <bdi>{ref}</bdi>}
      {at && (
        <>
          {kind !== "orders" ? " · " : ""}
          {late ? t("late") + " (" + late + ")" : t("due")} · <bdi>{stamp}</bdi>
        </>
      )}
      {free !== undefined && (
        <>
          {" "}
          · {t("freeStock")} {free}
        </>
      )}
      {!ref && t(kind)}
    </>
  );
}

export function FirstJob() {
  const ctx = useDesk();
  const {
    plan: { first, alerts },
    t,
  } = ctx;
  if (alerts || !first) return null;
  return (
    <button
      type="button"
      className="focus-now"
      data-testid="focus-now"
      data-kind={first.kind}
      data-late={first.late ?? 0}
      onClick={() => navigate(ctx, first, true)}
    >
      <Icon name={first.icon} size={19} />
      <span>
        <b>
          {t("firstTask")} · {t(first.label)}
        </b>{" "}
        <span>
          <Context task={first} compact />
        </span>
      </span>
      <Icon name="forward" size={18} />
    </button>
  );
}
export function WorkLinks({ menu = false }) {
  const ctx = useDesk();
  const { t, plan } = ctx;
  return (
    <>
      {menu && <PackAlert menu />}
      <div className="links priority">
        {plan.tasks.map((task) => (
          <button
            key={task.kind}
            type="button"
            data-task={task.kind}
            data-testid={
              !menu && task.kind === "pendingChecks"
                ? "today-checks"
                : undefined
            }
            onClick={() => navigate(ctx, task, false)}
          >
            <span
              className={
                "mark " + (task.late ? "red" : task.at ? "amber" : "blue")
              }
            >
              <Icon name={task.icon} size={19} />
            </span>
            <span className="line">
              <b>{t(task.label)}</b>
              <small>
                <Context task={task} />
              </small>
            </span>
            <span className="number">{task.count}</span>
            <Icon name="forward" size={16} />
          </button>
        ))}
      </div>
      {!plan.tasks.length && !plan.alerts && <Blank text={t("tasksDone")} />}
    </>
  );
}
