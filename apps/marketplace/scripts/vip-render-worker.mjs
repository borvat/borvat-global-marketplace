#!/usr/bin/env node
// BORVAT VIP render worker (isolated/staging first).
//
// Claims queued vip_render media jobs through the existing server RPCs,
// renders a vertical video solely from the approved draft stored in the
// job input (title/caption/script/price), uploads video + poster +
// captions to the private reels bucket, probes/decodes the result, runs
// the text moderation checks, and completes the job so the reel lands in
// pending_review. It never publishes and never uses seller-supplied text
// beyond the approved draft the server stored.
//
// Required env (server only, never ship to the browser):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_PUBLISHABLE_KEY
// Optional: VIP_RENDER_BATCH_ID, VIP_RENDER_MAX_JOBS (default 20),
//   VIP_RENDER_WORKER_ID, VIP_RENDER_FONT (Arabic-capable TTF),
//   VIP_RENDER_DURATION_SECONDS (default 8)
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export const VARIANT_LABELS = {
  introduction: "تعريف بالمنتج",
  real_use: "استخدام حقيقي",
  pre_purchase_question: "سؤال قبل الشراء",
};
const VARIANT_COLORS = {
  introduction: "0x101828",
  real_use: "0x0b3b2e",
  pre_purchase_question: "0x3b1d5a",
};
const EXTERNAL_CONTACT =
  /(whatsapp|telegram|signal|instagram\.com|facebook\.com|tiktok\.com|https?:\/\/|www\.|\+?\d[\d\s()-]{7,}\d|[\w.+-]+@[\w-]+\.[\w.-]+)/i;

export function formatPrice(priceCents) {
  return `€${(priceCents / 100).toFixed(2)}`;
}

export function wrapText(text, maxChars = 26) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    if (line && [...line, ...word].length + 1 > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 6);
}

export function vipRenderClaimRequest(workerId, batchId = null) {
  return {
    path: "/rest/v1/rpc/claim_reel_media_job_lane",
    body: { p_worker_id: workerId, p_lane: "vip_render", p_batch_id: batchId },
  };
}

export function moderationReasons(draft) {
  const reasons = [];
  const text = `${draft.title} ${draft.caption} ${draft.script}`;
  if (EXTERNAL_CONTACT.test(text)) reasons.push("external_contact_forbidden");
  if (!draft.title?.trim() || !draft.caption?.trim()) reasons.push("copy_missing");
  if (draft.rightsConsent !== true) reasons.push("rights_consent_missing");
  return reasons;
}

function env(name, required = true) {
  const value = process.env[name]?.trim();
  if (required && !value) throw new Error(`vip_render_env_missing:${name}`);
  return value;
}

async function api(path, { method = "GET", body, contentType } = {}) {
  const base = env("SUPABASE_URL").replace(/\/$/, "");
  const headers = {
    apikey: env("SUPABASE_PUBLISHABLE_KEY"),
    Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`,
  };
  let payload;
  if (body !== undefined) {
    if (Buffer.isBuffer(body)) {
      payload = body;
      headers["Content-Type"] = contentType ?? "application/octet-stream";
      headers["x-upsert"] = "true";
    } else {
      payload = JSON.stringify(body);
      headers["Content-Type"] = "application/json";
    }
  }
  const response = await fetch(`${base}${path}`, { method, headers, body: payload });
  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  if (!response.ok) {
    throw new Error(`${method} ${path} HTTP ${response.status}: ${text.slice(0, 500)}`);
  }
  return parsed;
}

async function renderJob(job, font, latinFont, durationSeconds) {
  const input = job.input ?? {};
  const draft = input.draft;
  if (!draft) throw new Error("vip_render_draft_missing");
  const reasons = moderationReasons(draft);
  const dir = await mkdtemp(join(tmpdir(), "borvat-vip-render-"));
  try {
    const titleFile = join(dir, "title.txt");
    const captionFile = join(dir, "caption.txt");
    const labelFile = join(dir, "label.txt");
    const priceFile = join(dir, "price.txt");
    await writeFile(titleFile, wrapText(draft.title.replaceAll("—", "-"), 20).join("\n"));
    await writeFile(captionFile, wrapText(draft.caption, 26).join("\n"));
    await writeFile(labelFile, VARIANT_LABELS[draft.variant] ?? draft.variant);
    await writeFile(priceFile, formatPrice(draft.priceCentsSnapshot));
    const frame = join(dir, "frame.png");
    const color = VARIANT_COLORS[draft.variant] ?? "0x101828";
    const draw = [
      `drawtext=fontfile=${latinFont}:text='BOR':fontcolor=white:fontsize=64:x=220:y=90`,
      `drawtext=fontfile=${latinFont}:text='V':fontcolor=0xe11d2e:fontsize=64:x=364:y=90`,
      `drawtext=fontfile=${latinFont}:text='AT':fontcolor=white:fontsize=64:x=408:y=90`,
      `drawtext=fontfile=${font}:textfile=${labelFile}:fontcolor=0xfacc15:fontsize=40:x=(w-text_w)/2:y=250`,
      `drawtext=fontfile=${font}:textfile=${titleFile}:fontcolor=white:fontsize=58:x=(w-text_w)/2:y=380:line_spacing=20`,
      `drawtext=fontfile=${font}:textfile=${captionFile}:fontcolor=0xe5e7eb:fontsize=40:x=(w-text_w)/2:y=620:line_spacing=18`,
      `drawtext=fontfile=${latinFont}:textfile=${priceFile}:fontcolor=white:fontsize=64:x=(w-text_w)/2:y=1090:box=1:boxcolor=0xe11d2e@0.9:boxborderw=24`,
    ].join(",");
    await run("ffmpeg", [
      "-y",
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      `color=c=${color}:s=720x1280`,
      "-vf",
      draw,
      "-frames:v",
      "1",
      frame,
    ]);
    const video = join(dir, "reel.mp4");
    await run("ffmpeg", [
      "-y",
      "-v",
      "error",
      "-loop",
      "1",
      "-i",
      frame,
      "-f",
      "lavfi",
      "-i",
      "anullsrc=channel_layout=stereo:sample_rate=44100",
      "-t",
      String(durationSeconds),
      "-vf",
      "zoompan=z='min(zoom+0.0008,1.06)':d=200:s=720x1280:fps=25,fade=t=in:st=0:d=0.4",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "25",
      "-c:a",
      "aac",
      "-shortest",
      "-movflags",
      "+faststart",
      video,
    ]);
    const poster = join(dir, "poster.jpg");
    await run("ffmpeg", [
      "-y",
      "-v",
      "error",
      "-ss",
      "1",
      "-i",
      video,
      "-frames:v",
      "1",
      "-q:v",
      "3",
      poster,
    ]);
    // Scan/probe: full decode + stream probe (ClamAV when available).
    await run("ffmpeg", ["-v", "error", "-i", video, "-f", "null", "-"]);
    let scan = "decode_clean";
    try {
      await run("clamscan", ["--no-summary", video]);
      scan = "clamav_clean";
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    const { stdout } = await run("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height,codec_name",
      "-show_entries",
      "format=duration,size",
      "-of",
      "json",
      video,
    ]);
    const probe = JSON.parse(stdout);
    const stream = probe.streams?.[0] ?? {};
    const videoBytes = await readFile(video);
    const checksum = createHash("sha256").update(videoBytes).digest("hex");
    const captions = `WEBVTT\n\n00:00.000 --> 00:${String(durationSeconds).padStart(2, "0")}.000\n${draft.script}\n`;
    const bucket = input.outputBucket ?? "borvat-reels-private";
    const upload = (path, bytes, type) =>
      api(`/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`, {
        method: "POST",
        body: bytes,
        contentType: type,
      });
    await upload(input.outputPath, videoBytes, "video/mp4");
    await upload(input.posterPath, await readFile(poster), "image/jpeg");
    await upload(input.captionsPath, Buffer.from(captions), "text/vtt");
    return {
      output: {
        bucket,
        objectPath: input.outputPath,
        posterPath: input.posterPath,
        captionsPath: input.captionsPath,
        checksumSha256: checksum,
        durationSeconds: Math.round(Number(probe.format?.duration ?? durationSeconds)),
        width: stream.width ?? 720,
        height: stream.height ?? 1280,
        sizeBytes: videoBytes.length,
        scan,
        probe,
        transcript: draft.script,
        musicRights: "none",
        voiceRights: "none",
        moderation: reasons.length ? "rejected" : "passed",
      },
      reasons,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function main() {
  const batchId = env("VIP_RENDER_BATCH_ID", false);
  const maxJobs = Number(env("VIP_RENDER_MAX_JOBS", false) ?? 20);
  const workerId = env("VIP_RENDER_WORKER_ID", false) ?? "borvat-vip-render-worker";
  const font =
    env("VIP_RENDER_FONT", false) ?? "/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf";
  const latinFont =
    env("VIP_RENDER_LATIN_FONT", false) ?? "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf";
  const durationSeconds = Number(env("VIP_RENDER_DURATION_SECONDS", false) ?? 8);
  const results = [];
  for (let i = 0; i < maxJobs; i += 1) {
    if (batchId) {
      const batchJobs = await api(
        `/rest/v1/reel_media_jobs?generation_batch_id=eq.${batchId}&select=id,status`,
      );
      if (batchJobs.length && batchJobs.every((j) => j.status === "succeeded")) break;
    }
    const claim = vipRenderClaimRequest(workerId, batchId ?? null);
    const job = await api(claim.path, { method: "POST", body: claim.body });
    if (!job) break;
    if (batchId && job.generation_batch_id !== batchId) {
      throw new Error(`vip_render_claim_batch_mismatch:${job.generation_batch_id}`);
    }
    try {
      const { output, reasons } = await renderJob(job, font, latinFont, durationSeconds);
      const done = await api("/rest/v1/rpc/complete_reel_media_job", {
        method: "POST",
        body: { p_job_id: job.id, p_output: output, p_moderation_reasons: reasons },
      });
      results.push({
        jobId: job.id,
        reelId: job.reel_id,
        variant: job.variant,
        batchId: job.input?.batchId ?? null,
        status: done.status,
        objectPath: output.objectPath,
        posterPath: output.posterPath,
        checksumSha256: output.checksumSha256,
        sizeBytes: output.sizeBytes,
        durationSeconds: output.durationSeconds,
        scan: output.scan,
        moderationReasons: reasons,
      });
      console.log(JSON.stringify(results[results.length - 1]));
    } catch (error) {
      await api("/rest/v1/rpc/fail_reel_media_job", {
        method: "POST",
        body: { p_job_id: job.id, p_error: String(error.message ?? error) },
      }).catch(() => {});
      throw error;
    }
  }
  console.log(JSON.stringify({ rendered: results.length, results }, null, 2));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message ?? error);
    process.exit(1);
  });
}
