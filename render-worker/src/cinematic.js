// Cinematic options for Highlite Reels: color grade, black bars, speed ramps, motion blur,
// cuts on the music's beat, an intro title card and player name tags.
// All of them are off unless the job's options turn them on, so plain clips look as before.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { config, ROOT } from "./config.js";
import { log } from "./log.js";

const run = promisify(execFile);

/* ---------- look: color grade, vignette, black bars ---------- */

/** FFmpeg filters for each color grade on the website. */
export const GRADES = {
  natural: "",
  punchy: "eq=contrast=1.12:saturation=1.3",
  "teal-orange": "colorbalance=rs=-0.08:gs=0.02:bs=0.12:rh=0.10:gh=0.02:bh=-0.10,eq=contrast=1.08:saturation=1.18",
  warm: "colorbalance=rm=0.06:bm=-0.06:rh=0.05:bh=-0.05,eq=contrast=1.05:saturation=1.1",
  cold: "colorbalance=rs=-0.04:bs=0.06:rm=-0.05:bm=0.08,eq=contrast=1.06:saturation=0.95",
  bw: "hue=s=0,eq=contrast=1.18:brightness=-0.02",
};

/** Height of each black bar for a 2.39:1 picture inside the frame; 0 for vertical videos. */
export function letterboxBar(options, w, h) {
  if (!options?.letterbox || h >= w) return 0;
  const bar = Math.round((h - w / 2.39) / 2);
  return bar > 0 ? bar - (bar % 2) : 0;
}

/** Color grade + vignette, applied to the picture before anything is drawn on it. */
export function gradeFilter(options) {
  const grade = GRADES[options?.grade];
  if (!grade) return "";
  return `${grade},vignette=angle=PI/5`;
}

/** Black bars, applied last so they sit on top of everything. */
export function barsFilter(bar) {
  if (!bar) return "";
  return `drawbox=x=0:y=0:w=iw:h=${bar}:color=black:t=fill,drawbox=x=0:y=ih-${bar}:w=iw:h=${bar}:color=black:t=fill`;
}

/* ---------- hit flash and kill counter ---------- */

const HIT_FLASH = { seconds: 0.12, brightness: 0.32 }; // white flash on the shot, fading out
const HIT_SHAKE = { seconds: 0.35, zoom: 0.96 }; // camera shake after the shot, settling down

/**
 * Hit flash + camera shake at each kill (seconds into the prepared video). The picture is always
 * cropped to 96% and scaled back (too little to notice), which leaves room to shake it.
 */
export function hitFxFilter(times, [w, h]) {
  const at = [...new Set(times.filter((t) => Number.isFinite(t) && t >= 0).map((t) => Number(t.toFixed(3))))];
  if (at.length === 0) return "";
  // 1 at the kill, falling to 0 after `d` seconds; overlapping kills add up (capped at 1).
  const env = (d) => `min(1,${at.map((t) => `between(t,${t},${(t + d).toFixed(3)})*(1-(t-${t})/${d})`).join("+")})`;
  const shake = env(HIT_SHAKE.seconds);
  const half = HIT_SHAKE.zoom / 2;
  return [
    `crop=w=trunc(iw*${half})*2:h=trunc(ih*${half})*2:x='(iw-ow)/2*(1+${shake}*sin(t*97))':y='(ih-oh)/2*(1+${shake}*cos(t*83))'`,
    `scale=${w}:${h}`,
    "setsar=1",
    `eq=brightness='${HIT_FLASH.brightness}*${env(HIT_FLASH.seconds)}':eval=frame`,
  ].join(",");
}

/** How long the kill counter badge stays on screen after a kill, and its fades (seconds). */
export const KILL_COUNT = { show: 1.1, fadeIn: 0.06, fadeOut: 0.25 };

/** Kill counter badge for the n-th kill of a play: "2 DOUBLE", ..., "5 ACE". Transparent PNG. */
export function killCountPicture(n, png, size) {
  if (fs.existsSync(png)) return png;
  return screenshot("killcount.html", { n }, png, size, { transparent: true });
}

/**
 * CSHighlite brand mark (top right) over every play. hud: the CS2 HUD is shown (its team bar fills
 * the top of a 9:16 video, so the mark goes under it). Transparent PNG.
 */
export function watermarkPicture(hud, bar, png, size) {
  if (fs.existsSync(png)) return png;
  return screenshot("watermark.html", { hud, bar: Math.round((bar * 1080) / Math.min(size[0], size[1])) }, png, size, { transparent: true });
}

/* ---------- speed: slow motion and speed ramps ---------- */

// Plain slow motion: each picked kill from 0.8 s before to 0.4 s after plays at half speed.
const SLOW = [{ from: -0.8, to: 0.4, speed: 0.5 }];
// Speed ramp: rush into the kill, drop hard into slow motion on the shot, then back to normal.
const RAMP = [
  { from: -1.0, to: -0.3, speed: 1.4 },
  { from: -0.3, to: 0.45, speed: 0.35 },
];

/**
 * Pieces of one recording, each with its speed: [{from, to, speed}], to = null for "until the end".
 * mode: which kills ("last" | "all" | "off"); ramp: speed ramps instead of plain slow motion.
 */
export function speedPieces(killTimes, mode, ramp, total) {
  const pieces = [];
  if (mode !== "off") {
    const kills = [...killTimes].sort((a, b) => a - b);
    const picked = mode === "all" ? kills : kills.slice(-1);
    let at = 0;
    for (const k of picked) {
      for (const p of ramp ? RAMP : SLOW) {
        const a = Math.max(at, k + p.from);
        const b = Math.min(total, k + p.to);
        if (b - a < 0.1) continue;
        if (a > at) pieces.push({ from: at, to: a, speed: 1 });
        pieces.push({ from: a, to: b, speed: p.speed });
        at = b;
      }
    }
    if (pieces.length > 0) pieces.push({ from: at, to: null, speed: 1 });
  }
  return pieces;
}

/** Where a moment of the recording ends up in the sped-up / slowed-down video. */
export function mapTime(pieces, t) {
  if (pieces.length === 0) return t;
  let out = 0;
  for (const p of pieces) {
    const end = p.to ?? Infinity;
    if (t <= end) return out + (t - p.from) / p.speed;
    out += (end - p.from) / p.speed;
  }
  return out;
}

const AUDIO_RATE = 48000;
const EDGE_FADE = 0.01; // seconds faded at each speed change, so the cut doesn't click

/**
 * Sound filters for one speed piece (its sound is 48 kHz, starting at 0).
 * Slowed: played slower and deeper, like a tape (asetrate). Stretching the sound to keep its pitch
 * (atempo) turns gunshots into warbly, metallic noise at 0.5x and below; this has no such artifacts,
 * and it is the deep "slow motion boom" of movie edits. Sped up (speed ramps, 1.4x): atempo, which is
 * clean at that speed. Each piece fades in/out over 10 ms where it meets another one.
 */
export function pieceAudio(piece, first, last) {
  const f = [];
  if (piece.speed < 1) f.push(`asetrate=${Math.round(AUDIO_RATE * piece.speed)}`, `aresample=${AUDIO_RATE}`);
  else if (piece.speed > 1) f.push(atempo(piece.speed));
  if (!first) f.push(`afade=t=in:d=${EDGE_FADE}`);
  if (!last && piece.to !== null) {
    const len = (piece.to - piece.from) / piece.speed;
    if (len > 3 * EDGE_FADE) f.push(`afade=t=out:st=${(len - EDGE_FADE).toFixed(4)}:d=${EDGE_FADE}`);
  }
  return f.join(",");
}

/** atempo only takes 0.5..2 per step in older FFmpeg: chain steps for other speeds. */
export function atempo(speed) {
  const steps = [];
  let s = speed;
  while (s < 0.5) { steps.push(0.5); s /= 0.5; }
  while (s > 2) { steps.push(2); s /= 2; }
  steps.push(Number(s.toFixed(4)));
  return steps.filter((x) => x !== 1).map((x) => `atempo=${x}`).join(",");
}

/**
 * Which kills to slow down: "off" (default), "last" or "all".
 * Older jobs only have slowMotionLastKill (true/false).
 */
export function slowMotionMode(options) {
  const mode = options?.slowMotion;
  if (mode === "all" || mode === "last" || mode === "off") return mode;
  return options?.slowMotionLastKill === true ? "last" : "off";
}

/* ---------- recording frame rate: smooth slow motion and motion blur ---------- */

// HLAE records offline (CS2 waits for each frame), so a higher rate only costs recording time and disk.
const MAX_RECORD_FPS = 480;

/**
 * Recording frame rate. Slow motion needs real frames for every output frame: at half speed a 120 fps
 * video needs a 240 fps recording, a 0.35x speed ramp about 343 fps. Without them the slowed part
 * repeats frames and looks like it freezes. Motion blur doubles that (pairs of frames are blended).
 */
export function recordFps(options, fps) {
  const ramp = options?.speedRamp === true;
  const slowest = slowMotionMode(options) === "off"
    ? 1
    : Math.min(1, ...(ramp ? RAMP : SLOW).map((p) => p.speed));
  const blur = options?.motionBlur ? 2 : 1;
  return Math.min(Math.ceil((fps * blur) / slowest), MAX_RECORD_FPS);
}

/** Frame rate of a recording (null if it can't be read). */
export async function frameRate(file) {
  try {
    const { stdout } = await run(config.ffprobe, [
      "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", file,
    ]);
    const [n, d] = stdout.trim().split("/").map(Number);
    const fps = d ? n / d : n;
    return fps > 0 ? fps : null;
  } catch {
    return null;
  }
}

/**
 * Filters that turn a piece of the recording, already slowed to `speed`, into the video's frame rate.
 * The recording has recFps * speed frames per second at that point: with motion blur, the frames that
 * fall into one output frame are blended (a 360 degree shutter); without it, the nearest one is kept.
 */
export function toVideoFps(recFps, speed, fps, motionBlur) {
  const perFrame = Math.round((recFps * speed) / fps);
  return [motionBlur && perFrame > 1 ? `tmix=frames=${perFrame}` : "", `fps=${fps}`].filter(Boolean).join(",");
}

/* ---------- beat sync ---------- */

/**
 * Finds the beat of a music file: tempo from how the loudness repeats, and the time of the first beat.
 * Returns { period, phase } in seconds, or null if no clear beat. Looks at the first 60 seconds.
 */
export async function detectBeat(file) {
  const rate = 8000;
  let pcm;
  try {
    const { stdout } = await run(config.ffmpeg, [
      "-hide_banner", "-loglevel", "error", "-t", "60", "-i", file, "-ac", "1", "-ar", String(rate), "-f", "f32le", "-",
    ], { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 });
    pcm = new Float32Array(stdout.buffer, stdout.byteOffset, Math.floor(stdout.length / 4));
  } catch (e) {
    log(`beat detection failed: ${e.message}`);
    return null;
  }
  const hop = 80; // 10 ms
  const frames = Math.floor(pcm.length / hop);
  if (frames < 500) return null;
  const energy = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let s = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) s += pcm[j] * pcm[j];
    energy[i] = Math.log(1e-9 + s);
  }
  const onset = new Float32Array(frames); // rises in loudness = drum hits
  for (let i = 1; i < frames; i++) onset[i] = Math.max(0, energy[i] - energy[i - 1]);

  // Tempo: the lag (70..180 BPM) where the onsets line up best with themselves.
  let best = 0;
  let bestLag = 0;
  for (let lag = Math.round(6000 / 180); lag <= Math.round(6000 / 70); lag++) {
    let sum = 0;
    for (let i = lag; i < frames; i++) sum += onset[i] * onset[i - lag];
    if (sum > best) { best = sum; bestLag = lag; }
  }
  if (!bestLag) return null;
  // Phase: where on that grid the hits are strongest.
  let bestPhase = 0;
  let bestScore = -1;
  for (let p = 0; p < bestLag; p++) {
    let score = 0;
    for (let i = p; i < frames; i += bestLag) score += onset[i];
    if (score > bestScore) { bestScore = score; bestPhase = p; }
  }
  const period = bestLag / 100;
  log(`music beat: ${(60 / period).toFixed(1)} BPM, first beat at ${(bestPhase / 100).toFixed(2)}s`);
  return { period, phase: bestPhase / 100 };
}

/**
 * New lengths for the parts so each cut lands on a beat. A part is only shortened, never by more than
 * one beat, and never so much that less than `keepAfter` seconds remain after its last kill.
 * parts: [{ length, lastKill (seconds into the part, or null) }]; overlap: transition length.
 */
export function beatLengths(parts, beat, overlap = 0, keepAfter = 1.0) {
  const out = [];
  let start = 0;
  for (const p of parts) {
    let len = p.length;
    if (beat && p.beatSync !== false) {
      const end = start + p.length - overlap / 2; // the moment the next part takes over
      const min = start + (p.lastKill ?? 0) + keepAfter - overlap / 2;
      const k = Math.floor((end - beat.phase) / beat.period);
      const onBeat = beat.phase + k * beat.period;
      if (onBeat >= min && end - onBeat <= beat.period) len = p.length - (end - onBeat);
    }
    out.push(len);
    start += len - overlap;
  }
  return out;
}

/* ---------- intro card and name tags (drawn by the browser) ---------- */

/** Screenshot of one of the endscreen/*.html pages with data in the URL hash. */
async function screenshot(page, data, png, [w, h], { transparent = false } = {}) {
  if (!config.browserExe) throw new Error("no Edge or Chrome found (set BROWSER_EXE in .env)");
  const pageW = w >= h ? 1920 : 1080;
  const pageH = w >= h ? 1080 : 1920;
  const zoom = Math.min(w, h) / 1080;
  const url = `${pathToFileURL(path.join(ROOT, "endscreen", page)).href}#${encodeURIComponent(JSON.stringify(data))}`;
  const args = [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", `--force-device-scale-factor=${zoom}`,
    "--no-first-run", "--no-default-browser-check", `--user-data-dir=${path.join(config.workDir, "browser-profile")}`,
    `--window-size=${pageW},${pageH}`, "--virtual-time-budget=5000", `--screenshot=${png}`,
  ];
  if (transparent) args.push("--default-background-color=00000000");
  args.push(url);
  await run(config.browserExe, args, { timeout: 60000 });
  if (!fs.existsSync(png)) throw new Error(`${page} screenshot was not created`);
  return png;
}

/** Intro title card picture: the reel's title, the player and the CSHighlite mark. */
export function introPicture(job, png, size) {
  const outro = job.outro ?? {};
  return screenshot("intro.html", {
    title: job.title || "My Highlite Reel",
    nickname: outro.nickname ?? job.segments?.[0]?.playerName ?? "",
    level: outro.level ?? null,
    levelColor: outro.levelColor ?? null,
    clips: job.segments?.length ?? 0,
    grade: job.options?.grade ?? "natural",
    bars: job.options?.letterbox === true,
  }, png, size);
}

/** Name tag over the start of one highlight: player, what they did, where. Transparent PNG. */
export function nameTagPicture(segment, index, total, bar, png, size) {
  return screenshot("nametag.html", {
    player: segment.playerName ?? "",
    label: segment.label ?? "",
    map: prettyMap(segment.mapName),
    round: segment.round ?? null,
    index: index + 1,
    total,
    bar: Math.round((bar * 1080) / Math.min(size[0], size[1])), // video pixels -> page pixels
  }, png, size, { transparent: true });
}

function prettyMap(map) {
  if (!map) return "";
  const m = map.replace(/^(de|cs|ar)_/, "");
  return m.charAt(0).toUpperCase() + m.slice(1);
}

/** Seconds the name tag stays on screen. */
export const NAME_TAG = { start: 0.25, end: 2.9, fade: 0.3 };
export const INTRO_SECONDS = 2.4;
