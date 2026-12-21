import type { DeskData } from "../../../../lib/commercial/merchant-desk";
import { commerceApi } from "../../../../lib/commercial/server-adapter";
import { readStatementPages } from "../../../../lib/commercial/statement-pages";

/** Only used when selected by the local seller workspace. No fallback to
 * a different statement endpoint after a failure or a change in scope. */
export async function fetchStatement(
  seller: string,
  previous?: DeskData | null,
  signal?: AbortSignal,
  onChange?: () => void,
) {
  const timeout = AbortSignal.timeout(30000);
  const scope = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let checking = false;
  const result = await readStatementPages(
    async (body) => {
      scope.throwIfAborted();
      if (body.action !== "open" && !checking) {
        checking = true;
        onChange?.();
      }
      return commerceApi<unknown>("merchant-settlement-pages", body, scope);
    },
    seller,
    previous,
  );
  scope.throwIfAborted();
  return result;
}
