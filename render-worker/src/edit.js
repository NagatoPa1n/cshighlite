import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { config } from "./config.js";
import { log } from "./log.js";

const run = promisify(execFile);
const TRANSITION_SECONDS = 0.3;
// The highlight detector keeps 3 seconds after the last kill (POST_ROLL_SECONDS).
const POST_ROLL_SECONDS = 3;

async function ffmpeg(args) {
  try {
    await run(config.ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", ...args], { maxBuffer: 16 * 1024 * 1024 });
  } catch (e) {
    throw new Error(`FFmpeg failed: ${(e.stderr || e.message).toString().trim().split("\n").slice(-3).join(" ")}`);
  }
}

export async function duration(file) {
  const { stdout } = await run(config.ffprobe, [
    "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file,
  ]);
  return Number(stdout.trim());
}

function encoderArgs() {
  // More frames need more bits: 24 Mbit/s cap above 60 fps, 16 Mbit/s otherwise.
  const maxrate = config.fps > 60 ? "24M" : "16M";
  const bufsize = config.fps > 60 ? "48M" : "32M";
  return config.videoEncoder === "h264_nvenc"
    ? ["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", "21", "-b:v", "0", "-maxrate", maxrate, "-bufsize", bufsize]
    : ["-c:v", "libx264", "-preset", "medium", "-crf", "20", "-maxrate", maxrate, "-bufsize", bufsize];
}

const AUDIO_ARGS = ["-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2"];

/** Scales/crops one recording to the output format and adds the slow-motion moment. */
export async function prepareSegment(rec, options, outFile) {
  const vertical = options?.format === "9:16";
  const [w, h] = vertical ? [1080, 1920] : [1920, 1080];
  const frame = vertical
    ? `crop=ih*9/16:ih,scale=${w}:${h}`
    : `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`;
  const base = `${frame},fps=${config.fps},setsar=1,format=yuv420p`;

  const inputs = ["-i", rec.video];
  if (rec.audio) inputs.push("-i", rec.audio);
  else inputs.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo");

  const total = await duration(rec.video);
  const killAt = total - POST_ROLL_SECONDS;
  let filter;
  if (options?.slowMotionLastKill && killAt > 1.5) {
    // Play from 0.8s before to 0.4s after the last kill at half speed.
    const a = (killAt - 0.8).toFixed(3);
    const b = (killAt + 0.4).toFixed(3);
    filter = [
      `[0:v]${base},split=3[v0][v1][v2]`,
      `[v0]trim=0:${a},setpts=PTS-STARTPTS[va]`,
      `[v1]trim=${a}:${b},setpts=2*(PTS-STARTPTS)[vb]`,
      `[v2]trim=${b},setpts=PTS-STARTPTS[vc]`,
      `[1:a]aresample=48000,asplit=3[a0][a1][a2]`,
      `[a0]atrim=0:${a},asetpts=PTS-STARTPTS[aa]`,
      `[a1]atrim=${a}:${b},asetpts=PTS-STARTPTS,atempo=0.5[ab]`,
      `[a2]atrim=${b},asetpts=PTS-STARTPTS[ac]`,
      `[va][aa][vb][ab][vc][ac]concat=n=3:v=1:a=1[v][a]`,
    ].join(";");
  } else {
    filter = `[0:v]${base}[v];[1:a]aresample=48000[a]`;
  }

  await ffmpeg([
    ...inputs,
    "-filter_complex", filter,
    "-map", "[v]", "-map", "[a]", "-t", String(total + 1),
    ...encoderArgs(), ...AUDIO_ARGS, "-shortest", outFile,
  ]);
  return outFile;
}

/** Joins prepared segments (fragmovie), adds music and writes the final MP4. */
export async function finish(parts, options, outFile, workDir) {
  let joined = parts[0];
  const transition = options?.transition ?? "cut";

  if (parts.length > 1) {
    joined = path.join(workDir, "joined.mp4");
    if (transition === "cut") {
      const list = path.join(workDir, "parts.txt");
      fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n"));
      await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", joined]);
    } else {
      const kind = transition === "flash" ? "fadewhite" : "fade";
      const lengths = await Promise.all(parts.map(duration));
      const inputs = parts.flatMap((p) => ["-i", p]);
      const chains = [];
      let v = "[0:v]";
      let a = "[0:a]";
      let offset = 0;
      for (let i = 1; i < parts.length; i++) {
        offset += lengths[i - 1] - TRANSITION_SECONDS;
        const vo = i === parts.length - 1 ? "[v]" : `[v${i}]`;
        const ao = i === parts.length - 1 ? "[a]" : `[a${i}]`;
        chains.push(`${v}[${i}:v]xfade=transition=${kind}:duration=${TRANSITION_SECONDS}:offset=${offset.toFixed(3)}${vo}`);
        chains.push(`${a}[${i}:a]acrossfade=d=${TRANSITION_SECONDS}${ao}`);
        v = vo;
        a = ao;
      }
      await ffmpeg([...inputs, "-filter_complex", chains.join(";"), "-map", "[v]", "-map", "[a]",
        ...encoderArgs(), ...AUDIO_ARGS, joined]);
    }
  }

  const music = findMusic(options?.music);
  if (music) {
    const total = await duration(joined);
    const fadeStart = Math.max(0, total - 1.5).toFixed(3);
    await ffmpeg([
      "-i", joined, "-stream_loop", "-1", "-i", music,
      "-filter_complex",
      `[1:a]volume=0.55,afade=t=out:st=${fadeStart}:d=1.5[m];[0:a]volume=0.8[g];[g][m]amix=inputs=2:duration=first:dropout_transition=0[a]`,
      "-map", "0:v", "-map", "[a]", "-c:v", "copy", ...AUDIO_ARGS, "-movflags", "+faststart", outFile,
    ]);
  } else {
    if (options?.music && options.music !== "none") log(`music "${options.music}" not found in music/, skipping it`);
    await ffmpeg(["-i", joined, "-c", "copy", "-movflags", "+faststart", outFile]);
  }
  return outFile;
}

export async function thumbnail(video, outFile) {
  const at = (await duration(video)) * 0.6;
  await ffmpeg(["-ss", at.toFixed(2), "-i", video, "-frames:v", "1", "-vf", "scale=1280:-2", "-q:v", "3", outFile]);
  return outFile;
}

function findMusic(name) {
  if (!name || name === "none") return null;
  for (const ext of [".mp3", ".m4a", ".ogg", ".wav"]) {
    const file = path.join(config.musicDir, name + ext);
    if (fs.existsSync(file)) return file;
  }
  return null;
}
