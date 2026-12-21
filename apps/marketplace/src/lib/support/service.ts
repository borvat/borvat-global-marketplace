import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { CatalogueClient } from "../catalog/seller-fields";
import {
  command,
  decodeDetail,
  decodeList,
  guid,
  prepShape,
  scopeFor,
  shopShape,
  stop,
  SupportFailure,
  type Audience,
  type Context,
  type Draft,
  type ShopRole,
} from "./contract";

const accepted = z.strictObject({
  status: z.literal("ok"),
  actor: guid,
  as: z.string(),
  company: guid.nullable(),
  store: guid.nullable(),
  data: z.unknown(),
});
const rejected = z.strictObject({ status: z.enum(["denied", "stale", "invalid", "unavailable"]) });
const receipt = z.strictObject({ key: guid, ticket: guid, revision: guid });
type Expected = { actor: string; as: Audience; company?: string; store?: string };

// No service-role credentials or server-side account overrides. The
// preview RPC is deliberately absent from the hosted generated types.
export function supportDesk(db: CatalogueClient) {
  async function verify(actor: string) {
    if (!guid.safeParse(actor).success) stop("identity");
    try {
      const { data, error } = await db.auth.getUser();
      if (!error && data.user?.id === actor) return;
    } catch {
      /* No user-controlled message goes into the error. */
    }
    stop("identity");
  }
  async function request(owner: Expected, input: Record<string, string | boolean | number>) {
    await verify(owner.actor);
    const failed = input.op === "send" ? "uncertain" : "unavailable";
    try {
      const { data, error } = await (db as Pick<SupabaseClient, "rpc">)
        .rpc("support_service_v1", {
          p_actor: owner.actor,
          p_request: input,
        })
        .retry(false)
        .abortSignal(AbortSignal.timeout(8000));
      await verify(owner.actor);
      if (error) stop(failed);
      const negative = rejected.safeParse(data);
      if (negative.success) stop(negative.data.status);
      const parsed = accepted.safeParse(data);
      if (!parsed.success) stop(failed);
      const r = parsed.data;
      if (
        r.actor !== owner.actor ||
        r.as !== owner.as ||
        r.company !== (owner.company ?? null) ||
        r.store !== (owner.store ?? null)
      )
        stop(failed);
      return r.data;
    } catch (e) {
      if (e instanceof SupportFailure) throw e;
      stop(failed);
    }
  }
  return {
    async shops(actor: string, as: ShopRole) {
      const result = await request({ actor, as }, { as, op: "shops" });
      const parsed = shopShape.array().min(1).safeParse(result);
      if (
        !parsed.success ||
        new Set(parsed.data.map((s) => s.store)).size !== parsed.data.length ||
        (as === "seller" && parsed.data.some((s) => s.status !== "active"))
      )
        stop();
      return parsed.data;
    },
    async prepare(ctx: Context, kind: "order" | "product", ref: string) {
      if (ctx.as !== "buyer" || !guid.safeParse(ref).success) stop("invalid");
      const data = await request(ctx, { ...scopeFor(ctx), op: "prepare", kind, ref });
      const result = prepShape.safeParse(data);
      if (
        !result.success ||
        result.data.ref !== ref ||
        (kind === "product" && result.data.quantity !== 1)
      )
        stop();
      return result.data;
    },
    async thread(ctx: Context, ticket: string) {
      if (!guid.safeParse(ticket).success) stop("invalid");
      return decodeDetail(
        ctx,
        ticket,
        await request(ctx, { ...scopeFor(ctx), ticket, op: "thread" }),
      );
    },
    async list(ctx: Context, page: number, pending: boolean) {
      if (!Number.isSafeInteger(page) || page < 0 || page > 999999 || typeof pending !== "boolean")
        stop("invalid");
      const data = await request(ctx, { ...scopeFor(ctx), op: "list", page, pending });
      return decodeList(ctx, page, pending, data);
    },
    async send(ctx: Context, draft: Draft, key: string) {
      const input = command(ctx, draft, key);
      const r = receipt.safeParse(await request(ctx, input));
      if (
        !r.success ||
        r.data.key !== key ||
        (draft.action !== "open" &&
          (r.data.ticket !== draft.thread.ticket || r.data.revision === draft.thread.revision))
      )
        stop("uncertain");
      return r.data;
    },
  };
}
