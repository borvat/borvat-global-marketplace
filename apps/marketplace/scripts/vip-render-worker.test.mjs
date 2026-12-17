import assert from "node:assert/strict";
import test from "node:test";
import {
  formatPrice,
  moderationReasons,
  vipRenderClaimRequest,
  wrapText,
} from "./vip-render-worker.mjs";

test("vip render worker formats price and wraps approved copy", () => {
  assert.equal(formatPrice(2995), "€29.95");
  assert.deepEqual(wrapText("شوف المنتج على بورفات", 10), ["شوف المنتج", "على بورفات"]);
});

test("vip render moderation rejects external contact and missing rights", () => {
  assert.deepEqual(
    moderationReasons({
      title: "منتج معتمد",
      caption: "ميزة معتمدة. شوف المنتج على بورفات.",
      script: "منتج معتمد. شوف المنتج على بورفات.",
      rightsConsent: true,
    }),
    [],
  );
  assert.ok(
    moderationReasons({
      title: "منتج",
      caption: "تواصل واتساب https://example.com",
      script: "",
      rightsConsent: false,
    }).includes("external_contact_forbidden"),
  );
});

test("vip worker claims only the vip_render lane", () => {
  assert.deepEqual(vipRenderClaimRequest("worker-1"), {
    path: "/rest/v1/rpc/claim_reel_media_job_lane",
    body: { p_worker_id: "worker-1", p_lane: "vip_render", p_batch_id: null },
  });
  assert.deepEqual(vipRenderClaimRequest("worker-1", "batch-1").body, {
    p_worker_id: "worker-1",
    p_lane: "vip_render",
    p_batch_id: "batch-1",
  });
});
