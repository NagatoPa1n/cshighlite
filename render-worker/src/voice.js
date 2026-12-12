// The players' own voice chat, taken out of the demo by the parser (`cshl-parser -voice`): one Ogg Opus
// file per stretch of talking, with its start tick, SteamID, name and team. Clean voice without the
// game sound around it, so Whisper hears every word, and it is known for sure who said it.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { config } from "./config.js";
import { getDemo } from "./demo.js";
import { log } from "./log.js";

const run = promisify(execFile);
const INDEX_VERSION = 1;
const RATE = 16000; // Whisper's sample rate

/** Can this PC take voice out of demos? */
export function voiceReady() {
  return !!config.parserExe && fs.existsSync(config.parserExe);
}

/** Voice index of a match's demo ({ tickRate, clips, dir }), made once and kept; null if not possible. */
export async function demoVoice(segment) {
  if (!voiceReady()) return null;
  try {
    const demo = await getDemo(segment.matchId, segment.demoUrl);
    const dir = path.join(config.workDir, "voice", path.basename(demo, ".dem"));
    const file = path.join(dir, "voice.json");
    let index = readIndex(file);
    if (!index) {
      fs.rmSync(dir, { recursive: true, force: true });
      const t0 = Date.now();
      await run(config.parserExe, ["-voice", demo, "-out", dir], { timeout: 5 * 60 * 1000, maxBuffer: 16 * 1024 * 1024 });
      index = readIndex(file);
      if (!index) throw new Error("the parser wrote no voice.json");
      log(`voice: ${index.clips.length} clips taken out of match ${segment.matchId} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
    return { ...index, dir };
  } catch (e) {
    log(`voice: can't take voice out of the demo (${(e.stderr || e.message).toString().trim().split("\n").pop()}), using the game sound`);
    return null;
  }
}

function readIndex(file) {
  try {
    const index = JSON.parse(fs.readFileSync(file, "utf8"));
    return index?.version === INDEX_VERSION && Array.isArray(index.clips) ? index : null;
  } catch {
    return null;
  }
}

/**
 * The clean voice heard in one recording, placed on its timeline:
 * [{ places: [{ from, to, speed, offset, seconds }], name, team, pcm }]: each clip with every stretch of it
 * the recording plays (from..to in recording seconds; offset/seconds: which part of the clip) and its sound
 * (16 kHz mono s16le).
 * rec.timeline says which demo ticks each stretch of the recording shows (killcam / enemy POV recordings
 * jump between ticks and can play faster). "My team" voice: only the player's team is heard in the video.
 */
export async function voiceInRecording(index, segment, rec, options) {
  if (!Array.isArray(rec.timeline)) return null;
  const rate = index.tickRate > 0 ? index.tickRate : 64;
  const team = playerTeam(index, segment);
  const audible = (c) => options?.voice !== "team" || !team || !c.team || c.team === team;

  // Each clip is transcribed whole, once (Whisper gets the full sentence), even when the recording shows
  // only part of it, or shows it twice (killcam: the same moment again from the enemy's eyes).
  const out = [];
  for (const c of index.clips) {
    if (!audible(c)) continue;
    const places = [];
    for (const part of rec.timeline) {
      const a = Math.max(c.startTick, part.startTick);
      const b = Math.min(c.endTick, part.endTick);
      if (b - a < 0.2 * rate) continue;
      const from = part.at + (a - part.startTick) / part.tickRate / part.speed;
      places.push({
        offset: (a - c.startTick) / rate, // seconds into the clip
        seconds: (b - a) / rate,
        from,
        to: from + (b - a) / rate / part.speed,
        speed: part.speed,
      });
    }
    if (places.length === 0) continue;
    const { stdout: pcm } = await run(config.ffmpeg, [
      "-hide_banner", "-loglevel", "error", "-i", path.join(index.dir, c.file),
      "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-",
    ], { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 });
    if (pcm.length === 0) continue;
    out.push({ places, name: c.name || null, team: c.team || null, pcm, first: Math.min(...places.map((p) => p.from)) });
  }
  return out.sort((x, y) => x.first - y.first);
}

/** The player's team in this round: from their own voice clips, else the other team of someone they killed. */
function playerTeam(index, segment) {
  const near = index.clips.filter((c) => c.endTick >= segment.startTick - 64 * 60 && c.startTick <= segment.endTick + 64 * 60);
  const own = near.find((c) => c.steamId === String(segment.steamId) && c.team)?.team;
  if (own) return own;
  const victim = near.find((c) => c.team && (segment.killVictims ?? []).includes(c.name))?.team
    ?? (segment.voice ?? []).find((v) => v.team && (segment.killVictims ?? []).includes(v.name))?.team;
  return victim === "T" ? "CT" : victim === "CT" ? "T" : null;
}
