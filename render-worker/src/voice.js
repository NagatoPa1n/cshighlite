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
      if (part.replay) continue; // the same moment again from the enemy's eyes: its voices were already heard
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
    out.push({ file: path.join(index.dir, c.file), places, name: c.name || null, team: c.team || null, pcm, first: Math.min(...places.map((p) => p.from)) });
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

const VOICE_LEVEL = 0.16; // loudness (RMS) every speaker is brought to: about 6 dB over the shooting once that is turned down
const MAX_VOICE_GAIN = 10;

/** How much to raise a clip so that its speech (not its pauses) reaches VOICE_LEVEL. */
export function voiceGain(pcm) {
  const step = RATE / 50; // 20 ms
  const loud = [];
  for (let at = 0; at + step <= pcm.length / 2; at += step) {
    let sum = 0;
    for (let i = 0; i < step; i++) sum += (pcm.readInt16LE((at + i) * 2) / 32768) ** 2;
    loud.push(Math.sqrt(sum / step));
  }
  const top = loud.sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(loud.length * 0.3)));
  const rms = top.reduce((a, b) => a + b, 0) / Math.max(1, top.length);
  return rms < 0.0005 ? 0 : Math.min(MAX_VOICE_GAIN, VOICE_LEVEL / rms);
}

/**
 * Puts the players' clean voices over a recording made without voice chat: all equally loud, with the game turned
 * down while somebody talks. Returns the new sound file, or null when nobody audible talked.
 */
export async function addVoice(rec, index, segment, options, outFile) {
  const clips = (await voiceInRecording(index, segment, rec, options)) ?? [];
  const inputs = rec.audio ? ["-i", rec.audio] : ["-f", "lavfi", "-t", String(rec.seconds), "-i", "anullsrc=r=48000:cl=stereo"];
  const chains = [];
  let n = 0;
  for (const c of clips) {
    const gain = voiceGain(c.pcm);
    if (!gain) continue;
    for (const p of c.places) {
      n++;
      inputs.push("-i", c.file);
      chains.push(`[${n}:a]atrim=${p.offset.toFixed(3)}:${(p.offset + p.seconds).toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,` +
        `aformat=sample_fmts=fltp:channel_layouts=stereo${p.speed !== 1 ? `,atempo=${p.speed}` : ""},highpass=f=90,volume=${gain.toFixed(3)},` +
        `alimiter=limit=0.8:level=0,adelay=${Math.round(p.from * 1000)}:all=1[v${n}]`);
    }
  }
  if (n === 0) return null;
  const all = Array.from({ length: n }, (_, i) => `[v${i + 1}]`).join("");
  chains.push(`${all}amix=inputs=${n}:duration=longest:normalize=0,apad,asplit[talk][key]`);
  chains.push("[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[game]");
  chains.push("[game][key]sidechaincompress=threshold=0.015:ratio=8:attack=15:release=300[low]");
  chains.push("[low][talk]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95:level=0[a]");
  await run(config.ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", ...inputs, "-filter_complex", chains.join(";"),
    "-map", "[a]", "-c:a", "pcm_s16le", outFile], { maxBuffer: 16 * 1024 * 1024 });
  return outFile;
}
