import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const env = (key, fallback) => (process.env[key] && process.env[key].trim()) || fallback;
const abs = (p) => (path.isAbsolute(p) ? p : path.join(ROOT, p));

export const config = {
  amqpUrl: env("AMQP_URL", "amqp://guest:guest@localhost:5672/"),
  cs2Exe: env("CS2_EXE", "") || findCs2(),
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
  musicDir: path.join(ROOT, "music"),
};

export const QUEUES = { jobs: "render.jobs", events: "render.events" };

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
