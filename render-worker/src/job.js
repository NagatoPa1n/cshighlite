import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { Cs2 } from "./cs2.js";
import { getDemo } from "./demo.js";
import { finish, prepareSegment, thumbnail } from "./edit.js";
import { log } from "./log.js";
import { applyView, loadDemo, recordSegment, setupRecording } from "./record.js";

/** Records and edits one job. report(status, progress) is called along the way. */
export async function render(job, report) {
  const workDir = path.join(config.workDir, "jobs", job.jobId);
  fs.mkdirSync(workDir, { recursive: true });
  // Kept so the job can be re-run with `npm run replay` while debugging.
  fs.writeFileSync(path.join(workDir, "job.json"), JSON.stringify(job, null, 2));
  const segments = job.segments ?? [];
  if (segments.length === 0) throw new Error("Job has no segments");
  log(`job ${job.jobId}: ${job.kind} "${job.title ?? ""}" with ${segments.length} segment(s)`);

  report("RECORDING", 1);
  // Download all demos first so CS2 isn't kept waiting.
  const demos = new Map();
  for (const s of segments) {
    if (!demos.has(s.matchId)) demos.set(s.matchId, await getDemo(s.matchId, s.demoUrl));
  }

  const cs2 = new Cs2(path.join(workDir, "cs2-console.log"));
  const recordings = [];
  try {
    await cs2.start();
    await setupRecording(cs2);
    report("RECORDING", 5);

    let loaded = null;
    for (const [i, s] of segments.entries()) {
      if (loaded !== s.matchId) {
        await loadDemo(cs2, demos.get(s.matchId));
        await applyView(cs2, job.options);
        loaded = s.matchId;
      }
      recordings.push(await recordSegment(cs2, s, path.join(workDir, `seg-${i + 1}`), job.options));
      report("RECORDING", 5 + Math.round(((i + 1) / segments.length) * 65));
    }
  } finally {
    await cs2.quit();
  }

  report("ENCODING", 72);
  const parts = [];
  for (const [i, rec] of recordings.entries()) {
    parts.push(await prepareSegment(rec, job.options, path.join(workDir, `part-${i + 1}.mp4`)));
    report("ENCODING", 72 + Math.round(((i + 1) / recordings.length) * 18));
  }
  const final = await finish(parts, job.options, path.join(workDir, "final.mp4"), workDir);
  const thumb = await thumbnail(final, path.join(workDir, "thumbnail.jpg"));

  report("ENCODING", 95);
  await upload(job.videoUploadUrl, final, "video/mp4");
  await upload(job.thumbnailUploadUrl, thumb, "image/jpeg");

  // Keep the console log and final video of the last jobs for checking; drop the big recordings.
  for (const entry of fs.readdirSync(workDir)) {
    if (entry.startsWith("seg-") || entry.startsWith("part-") || entry === "joined.mp4") {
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
  if (!res.ok) throw new Error(`Upload of ${path.basename(file)} failed: HTTP ${res.status} ${await res.text()}`);
  log(`uploaded ${path.basename(file)} (${(body.length / 1e6).toFixed(1)} MB)`);
}

