import { keepAwake } from "./awake.js";
import { trimAfterKills } from "./shots.js";
import fs from "node:fs";
import path from "node:path";
import { config, videoSettings } from "./config.js";
import { Cs2 } from "./cs2.js";
import { getDemo } from "./demo.js";
import { INTRO_SECONDS, introPicture, recordFps } from "./cinematic.js";
import { endScreen, finish, imageClip, prepareSegment, telegramCopy, thumbnail, videoSize } from "./edit.js";
import { log } from "./log.js";
import { addVoice, demoVoice } from "./voice.js";
import { jobSteps, Progress } from "./progress.js";
import { applyView, loadDemo, recordHighlight, setupRecording } from "./record.js";

/** Time to record and edit a long reel: a link with less left than this would run out before the upload. */
const LINK_MARGIN_MS = 30 * 60_000;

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

/** Stops before CS2 starts when the finished video couldn't be uploaded any more. The website knows these words. */
export function checkLinks(job, now = Date.now()) {
  const ends = linkEnds(job.videoUploadUrl);
  if (ends !== null && ends - now < LINK_MARGIN_MS) {
    throw new Error("This video waited too long for the render PC. Render it again.");
  }
}

/** Records and edits one job. report(status, progress) is called along the way, every time the percent changes. */
export async function render(job, report) {
  const clock = { current: null };
  let ok = false;
  try {
    await make(job, report, clock);
    ok = true;
  } finally {
    clock.current?.stop(ok); // before DONE or FAILED is reported, so no late percent follows it
  }
}

async function make(job, report, clock) {
  const workDir = path.join(config.workDir, "jobs", job.jobId);
  fs.mkdirSync(workDir, { recursive: true });
  // Kept so the job can be re-run with `npm run replay` while debugging.
  fs.writeFileSync(path.join(workDir, "job.json"), JSON.stringify(job, null, 2));
  // Each piece ends 0.5 s after its last kill (see trimAfterKills).
  const segments = (job.segments ?? []).map((s) => trimAfterKills(s));
  if (segments.length === 0) throw new Error("Job has no segments");
  checkLinks(job);
  const video = videoSettings(job.options);
  log(`job ${job.jobId}: ${job.kind} "${job.title ?? ""}" with ${segments.length} segment(s), ${video.label}`);

  const progress = new Progress(
    jobSteps(segments, new Set(segments.map((s) => s.matchId)).size, recordFps(job.options, video.fps)),
    report, path.join(config.workDir, "timings.json"));
  clock.current = progress;
  progress.next(); // demos
  // Download all demos first so CS2 isn't kept waiting.
  const demos = new Map();
  for (const s of segments) {
    if (!demos.has(s.matchId)) demos.set(s.matchId, await getDemo(s.matchId, s.demoUrl));
  }

  // Screen and PC stay on while CS2 records (a sleeping or locked screen makes CS2 draw at 2-3 fps).
  const letSleep = keepAwake();
  const cs2 = new Cs2(path.join(workDir, "cs2-console.log"));
  const recordings = [];
  try {
    progress.next(); // start CS2
    let loaded = null;
    const open = async () => {
      await cs2.start(...video.record);
      // Motion blur records twice the frames and blends them later.
      await setupRecording(cs2, recordFps(job.options, video.fps));
      loaded = null;
    };
    await open();

    for (const [i, s] of segments.entries()) {
      progress.next(); // record this highlight
      for (let attempt = 1; ; attempt++) try {
        if (loaded !== s.matchId) {
          await loadDemo(cs2, demos.get(s.matchId));
          await applyView(cs2, job.options);
          loaded = s.matchId;
        }
        // Voice chat: the clean voices out of the demo are put over the game afterwards (louder than the shooting).
        // CS2 plays them itself only when they can't be taken out of the demo.
        const dir = path.join(workDir, `seg-${i + 1}${attempt > 1 ? `-again${attempt}` : ""}`);
        const voices = job.options?.voice === "off" ? null : await demoVoice(s);
        const rec = await recordHighlight(cs2, s, dir, voices ? { ...job.options, voice: "off" } : job.options);
        if (voices) {
          try {
            rec.audio = (await addVoice(rec, voices, s, job.options, path.join(dir, "with-voice.wav"))) ?? rec.audio;
          } catch (e) {
            log(`voice: could not be added (${(e.stderr || e.message).toString().trim().split("\n").pop()})`);
          }
        }
        recordings.push(rec);
        break;
      } catch (e) {
        // CS2 froze, crashed or stopped answering: once more with a fresh CS2; what is already recorded is kept.
        if (attempt < 3 && (e.code === "CS2_FROZEN" || /Lost connection to the CS2 console|CS2 could not draw|Timed out waiting for CS2/.test(e.message))) {
          log(`round ${s.round}: ${e.message}`);
          log(`starting CS2 again and recording round ${s.round} once more (try ${attempt + 1} of 3)`);
          await cs2.quit();
          await open();
          continue;
        }
        // CS2 closing while it plays a demo means it crashed on that demo (seen with some FACEIT
        // demos, also without HLAE). Say so instead of the bare "Lost connection" message.
        if (/Lost connection to the CS2 console/.test(e.message)) {
          throw new Error(
            `CS2 crashed while playing the demo of match ${s.matchId} (round ${s.round}). ` +
            "This demo can't be played by CS2 right now; pick highlights from another match.",
          );
        }
        throw e;
      }
    }
  } finally {
    letSleep();
    await cs2.quit();
  }

  // CS2 can't make its window bigger than the screen: then a 2K video is upscaled from a smaller recording.
  if (recordings.length > 0) {
    const got = await videoSize(recordings[0].video);
    const [rw, rh] = video.record;
    if (got.width < rw || got.height < rh) {
      log(`warning: asked CS2 for ${rw}x${rh} but it recorded ${got.width}x${got.height} (screen too small?); the video is upscaled`);
    }
  }

  const parts = [];
  for (const [i, rec] of recordings.entries()) {
    progress.next(); // edit this highlight
    parts.push(await prepareSegment(rec, job.options, path.join(workDir, `part-${i + 1}.mp4`), video,
      { segment: segments[i], index: i, total: recordings.length, workDir }));
  }
  progress.next(); // intro, end screen, joining, music
  // Intro title card (Highlite Reel option). A failure here never fails the video.
  if (job.options?.intro) {
    try {
      const png = await introPicture(job, path.join(workDir, "intro.png"), video.out);
      parts.unshift(await imageClip(png, INTRO_SECONDS, path.join(workDir, "part-intro.mp4"), video));
    } catch (e) {
      log(`intro card skipped: ${e.message}`);
    }
  }
  // End screen with the player's FACEIT level + CSHighlite ad. A failure here never fails the video.
  if (job.outro) {
    try {
      const end = await endScreen(job.outro, job.options, path.join(workDir, "part-end.mp4"), workDir, video);
      if (end) parts.push(end);
    } catch (e) {
      log(`end screen skipped: ${e.message}`);
    }
  }
  const final = await finish(parts, job.options, path.join(workDir, "final.mp4"), workDir, video);
  const thumb = await thumbnail(final, path.join(workDir, "thumbnail.jpg"));

  progress.next(); // upload
  await upload(job.videoUploadUrl, final, "video/mp4");
  await upload(job.thumbnailUploadUrl, thumb, "image/jpeg");
  // A copy small enough for the Telegram bot to send in chat (the bot falls back to a link without it).
  if (job.telegramUploadUrl) {
    try {
      const small = await telegramCopy(final, path.join(workDir, "telegram.mp4"));
      await upload(job.telegramUploadUrl, small, "video/mp4");
    } catch (e) {
      log(`Telegram copy skipped: ${e.message}`);
    }
  }

  // Keep the console log and final video of the last jobs for checking; drop the big recordings.
  for (const entry of fs.readdirSync(workDir)) {
    if (entry.startsWith("seg-") || entry.startsWith("part-") || entry.startsWith("beat-") || entry === "joined.mp4" || entry === "telegram.mp4") {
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

