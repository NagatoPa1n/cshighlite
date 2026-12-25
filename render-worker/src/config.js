import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const env = (key, fallback) => (process.env[key] && process.env[key].trim()) || fallback;
const abs = (p) => (path.isAbsolute(p) ? p : path.join(ROOT, p));

export const config = {
  amqpUrl: env("AMQP_URL", "amqp://guest:guest@localhost:5672/"),
  cs2Exe: env("CS2_EXE", "") || findCs2(),
  steamExe: env("STEAM_EXE", "") || findSteam(),
  hlaeDir: abs(env("HLAE_DIR", "tools/hlae")),
  ffmpeg: abs(env("FFMPEG", "tools/ffmpeg/bin/ffmpeg.exe")),
  ffprobe: abs(env("FFPROBE", "tools/ffmpeg/bin/ffprobe.exe")),
  workDir: abs(env("WORK_DIR", "work")),
  width: Number(env("RECORD_WIDTH", "1920")),
  height: Number(env("RECORD_HEIGHT", "1080")),
  fps: Number(env("RECORD_FPS", "120")),
  netconPort: Number(env("NETCON_PORT", "2121")),
  cs2StartTimeoutMs: Number(env("CS2_START_TIMEOUT", "180")) * 1000,
  demoLoadMs: Number(env("DEMO_LOAD_SECONDS", "5")) * 1000,
  tickOffset: Number(env("TICK_OFFSET", "0")),
  videoEncoder: env("VIDEO_ENCODER", "h264_nvenc"),
  // Encoder HLAE uses while CS2 records. x264 (CPU) by default: a test with h264_nvenc recorded slower
  // (about 9.5 instead of 15 frames a second), because every frame then also has to go back to the GPU.
  recordEncoder: env("RECORD_ENCODER", "libx264"),
  musicDir: path.join(ROOT, "music"),
  // Edge or Chrome, used headless to draw the video end screen (endscreen/endscreen.html)
  browserExe: env("BROWSER_EXE", "") || findBrowser(),
  // Voice chat subtitles: whisper.cpp's command line program and a multilingual model
  whisperExe: abs(env("WHISPER_EXE", "tools/whisper/whisper-cli.exe")),
  // Optional GPU (CUDA) build of whisper.cpp: tried first when present, the CPU build above is the fallback.
  whisperGpuExe: abs(env("WHISPER_GPU_EXE", "tools/whisper-cuda/whisper-cli.exe")),
  whisperModel: abs(env("WHISPER_MODEL", "tools/whisper/ggml-large-v3-turbo.bin")),
  // The demo parser built for Windows (update-2d-replay.bat): takes the players' clean voice out of demos
  parserExe: abs(env("PARSER_EXE", "tools/parser/cshl-parser.exe")),
  // Subtitles translated into Russian: Claude through the Anthropic API (optional)
  anthropicKey: env("ANTHROPIC_API_KEY", ""),
  translateModel: env("TRANSLATE_MODEL", "claude-haiku-5-5"),
};

export const QUEUES = { jobs: "render.jobs", events: "render.events", links: "render.links" };

/** Quality choices on the website: landscape size of the recording and the final video. */
const QUALITIES = { hd: [1280, 720], fhd: [1920, 1080], "2k": [2560, 1440] };
const FPS_CHOICES = [60, 90, 120];
/**
 * Highest frame rate of the finished video. iPhone Photos treats saved videos above 60 fps as
 * Slo-mo and plays their middle slowed down, so 90/120 fps are off for now. The game can still be
 * recorded faster (motion blur, slow motion); only the final file is capped.
 */
const MAX_OUT_FPS = 60;

/**
 * Size and frame rate for one job, from the options picked on the website.
 * Jobs without them (sent before these options existed) record at RECORD_WIDTH x RECORD_HEIGHT
 * and RECORD_FPS from .env and come out in Full HD, as before.
 *   record: CS2 window size; out: final video size (portrait when the format is 9:16).
 */
export function videoSettings(options) {
  const quality = QUALITIES[options?.quality];
  const asked = FPS_CHOICES.includes(Number(options?.fps)) ? Number(options.fps) : config.fps;
  const fps = Math.min(asked, MAX_OUT_FPS);
  const record = quality ?? [config.width, config.height];
  const [w, h] = quality ?? [1920, 1080];
  const out = options?.format === "9:16" ? [h, w] : [w, h];
  return { record, out, fps, label: `${out[0]}x${out[1]} ${fps}fps` };
}

/** Finds Microsoft Edge (always on Windows) or Google Chrome. */
function findBrowser() {
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ];
  return candidates.find((p) => fs.existsSync(p)) || "";
}

/** Finds steam.exe in the usual install folders. */
function findSteam() {
  for (const root of ["C:\\Program Files (x86)\\Steam", "C:\\Program Files\\Steam"]) {
    const exe = path.join(root, "steam.exe");
    if (fs.existsSync(exe)) return exe;
  }
  return "";
}

/** Finds cs2.exe in any Steam library folder. */
function findCs2() {
  const rel = path.join("steamapps", "common", "Counter-Strike Global Offensive", "game", "bin", "win64", "cs2.exe");
  const steamRoots = ["C:\\Program Files (x86)\\Steam", "C:\\Program Files\\Steam"];
  const libraries = new Set(steamRoots);
  for (const root of steamRoots) {
    try {
      const vdf = fs.readFileSync(path.join(root, "steamapps", "libraryfolders.vdf"), "utf8");
      for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libraries.add(m[1].replace(/\\\\/g, "\\"));
    } catch {
      // no Steam here
    }
  }
  for (const lib of libraries) {
    const exe = path.join(lib, rel);
    if (fs.existsSync(exe)) return exe;
  }
  return "";
}
