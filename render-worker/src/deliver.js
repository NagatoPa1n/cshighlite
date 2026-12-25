import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { telegramCopy } from "./edit.js";
import { log } from "./log.js";

/*
 * Getting a finished video to the website, also when the job waited longer than its upload links work.
 * A video that is finished but could not be uploaded gets a note (unsent.json) in its folder; it is sent
 * again when the worker starts, and every few minutes, with new links from the backend. The player then
 * finds it in My clips (and in Telegram), without rendering it again.
 */

/** Time to record and edit a long reel: a link with less left than this would run out before the upload. */
export const RENDER_MARGIN_MS = 30 * 60_000;
const UPLOAD_MARGIN_MS = 5 * 60_000;
const NOTE = "unsent.json";
const MAX_TRIES = 30;

/** When a signed storage link stops working (ms), or null when it doesn't say. */
export function linkEnds(url) {
  try {
    const q = new URL(url).searchParams;
    const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(q.get("X-Amz-Date") ?? "");
    const seconds = Number(q.get("X-Amz-Expires"));
    return m && seconds ? Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6]) + seconds * 1000 : null;
  } catch {
    return null;
  }
}

/** Whether the job's links stop working within this many ms. */
export function linksRunOut(job, withinMs = RENDER_MARGIN_MS, now = Date.now()) {
  const ends = linkEnds(job.videoUploadUrl);
  return ends !== null && ends - now < withinMs;
}

function useLinks(job, links) {
  job.videoUploadUrl = links.videoUploadUrl;
  job.thumbnailUploadUrl = links.thumbnailUploadUrl;
  job.telegramUploadUrl = links.telegramUploadUrl;
  for (const s of job.segments ?? []) s.demoUrl = links.demoUrls?.[s.matchId] ?? s.demoUrl;
}

/** Before CS2 starts: new links when the old ones would run out, or a clear stop. The website knows these words. */
export async function readyLinks(job, askLinks) {
  if (!linksRunOut(job)) return;
  log("this job waited long: asking the server for new links");
  const links = await askLinks(job.jobId);
  if (links?.videoUploadUrl) useLinks(job, links);
  else throw new Error("This video waited too long for the render PC. Render it again.");
}

/** Uploads the finished video, its picture and the Telegram copy. */
export async function deliver(job, workDir, askLinks) {
  const final = path.join(workDir, "final.mp4");
  try {
    if (linksRunOut(job, UPLOAD_MARGIN_MS)) {
      const links = await askLinks(job.jobId);
      if (links?.videoUploadUrl) useLinks(job, links);
    }
    await upload(job.videoUploadUrl, final, "video/mp4");
    await upload(job.thumbnailUploadUrl, path.join(workDir, "thumbnail.jpg"), "image/jpeg");
  } catch (e) {
    try {
      const note = readNote(workDir);
      fs.writeFileSync(path.join(workDir, NOTE), JSON.stringify({ tries: (note?.tries ?? 0) + 1, error: e.message }));
      log("the finished video is kept and will be sent again later");
    } catch {
      // the upload error is the one to report
    }
    throw e;
  }
  // A copy small enough for the Telegram bot to send in chat (the bot falls back to a link without it).
  if (job.telegramUploadUrl) {
    try {
      const small = await telegramCopy(final, path.join(workDir, "telegram.mp4"));
      await upload(job.telegramUploadUrl, small, "video/mp4");
    } catch (e) {
      log(`Telegram copy skipped: ${e.message}`);
    }
  }
}

/** Sends finished videos that could not be uploaded before. report(jobId, status, progress) tells the website. */
export async function sendUnsent(askLinks, report, jobsDir = path.join(config.workDir, "jobs")) {
  if (!fs.existsSync(jobsDir)) return;
  for (const id of fs.readdirSync(jobsDir)) {
    const workDir = path.join(jobsDir, id);
    const note = readNote(workDir);
    if (!note || note.tries >= MAX_TRIES || !fs.existsSync(path.join(workDir, "final.mp4"))) continue;
    try {
      const links = await askLinks(id);
      if (!links) return; // the server doesn't answer: next time
      if (links.gone || links.status === "DONE") {
        log(`video ${id}: ${links.gone ? "the player deleted it" : "already on the website"}, nothing to send`);
        fs.rmSync(path.join(workDir, NOTE), { force: true });
        continue;
      }
      if (!links.videoUploadUrl) return; // the server could not make links now: next time
      log(`sending the finished video ${id} to its player`);
      const job = JSON.parse(fs.readFileSync(path.join(workDir, "job.json"), "utf8"));
      useLinks(job, links);
      await deliver(job, workDir, askLinks);
      report(id, "DONE", 100);
      fs.rmSync(path.join(workDir, NOTE), { force: true });
      cleanUp(workDir);
      log(`video ${id} is on the website now`);
    } catch (e) {
      log(`video ${id} could not be sent: ${e.message}`);
    }
  }
}

function readNote(workDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(workDir, NOTE), "utf8"));
  } catch {
    return null;
  }
}

/** Keeps the console log and final video of the last jobs for checking; drops the big recordings. */
export function cleanUp(workDir) {
  for (const entry of fs.readdirSync(workDir)) {
    if (/^(seg|part|beat)-/.test(entry) || entry === "joined.mp4" || entry === "telegram.mp4") {
      fs.rmSync(path.join(workDir, entry), { recursive: true, force: true });
    }
  }
}

async function upload(url, file, contentType) {
  if (!url) {
    log(`no upload URL, keeping ${file}`);
    return;
  }
  const body = fs.readFileSync(file);
  const res = await fetch(url, { method: "PUT", body, headers: { "Content-Type": contentType } });
  if (!res.ok) {
    const answer = await res.text();
    log(`upload answer: ${answer.slice(0, 600)}`); // the storage's XML is for this window, not for players
    throw new Error(`Upload of ${path.basename(file)} failed: HTTP ${res.status} ${/<Message>([^<]*)/.exec(answer)?.[1] ?? ""}`.trim());
  }
  log(`uploaded ${path.basename(file)} (${(body.length / 1e6).toFixed(1)} MB)`);
}
