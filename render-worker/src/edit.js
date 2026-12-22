import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { config, ROOT } from "./config.js";
import { log } from "./log.js";
import {
  barsFilter, beatLengths, detectBeat, frameRate, gradeFilter, hitFxFilter, KILL_COUNT, killCountPicture, letterboxBar,
  mapTime, nameTagPicture, NAME_TAG,
  pieceAudio, slowMotionMode, speedPieces, toVideoFps, watermarkPicture } from "./cinematic.js";
import { makeSubtitles } from "./subtitles.js";

const run = promisify(execFile);
const TRANSITION_SECONDS = 0.3;
// The highlight detector keeps 3 seconds after the last kill (POST_ROLL_SECONDS).
const POST_ROLL_SECONDS = 3;

async function ffmpeg(args, cwd) {
  try {
    await run(config.ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", ...args], { maxBuffer: 16 * 1024 * 1024, cwd });
  } catch (e) {
    throw new Error(`FFmpeg failed: ${(e.stderr || e.message).toString().trim().split("\n").slice(-3).join(" ")}`);
  }
}

export async function duration(file) {
  let stdout;
  try {
    ({ stdout } = await run(config.ffprobe, [
      "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file,
    ]));
  } catch (e) {
    const why = (e.stderr || e.message).toString().trim().split("\n").slice(-2).join(" ");
    throw new Error(`Can't read ${path.basename(path.dirname(path.dirname(file)))}/${path.basename(file)}: ${why}`);
  }
  const seconds = Number(stdout.trim());
  if (!(seconds > 0)) throw new Error(`Can't read the length of ${file}`);
  return seconds;
}

/** Width x height and fps of a video file. */
export async function videoSize(file) {
  const { stdout } = await run(config.ffprobe, [
    "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file,
  ]);
  const [width, height] = stdout.trim().split(",").map(Number);
  return { width, height };
}

function encoderArgs(video) {
  // More pixels and more frames need more bits: Full HD gets a 16 Mbit/s cap (24 above 60 fps),
  // other sizes get the same per pixel (HD about 7/11, 2K about 28/43).
  const pixels = (video.out[0] * video.out[1]) / (1920 * 1080);
  const cap = Math.round((video.fps > 60 ? 24 : 16) * pixels);
  const maxrate = `${cap}M`;
  const bufsize = `${cap * 2}M`;
  return config.videoEncoder === "h264_nvenc"
    ? ["-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-cq", "21", "-b:v", "0", "-maxrate", maxrate, "-bufsize", bufsize]
    : ["-c:v", "libx264", "-preset", "medium", "-crf", "20", "-maxrate", maxrate, "-bufsize", bufsize];
}

const AUDIO_ARGS = ["-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2"];

/**
 * Joins the recordings of one highlight's kill moments into one recording with hard cuts.
 * Returns { video, audio, seconds } like recordSegment, so prepareSegment treats it the same.
 * Audio is padded/trimmed to each video's length so picture and sound stay in sync.
 * A take with speed (e.g. 1.1 for an enemy POV shot) plays that much faster, sound included.
 */
export async function joinTakes(takes, outDir) {
  const recorded = await Promise.all(takes.map((t) => duration(t.video)));
  const speeds = takes.map((t) => (t.speed > 0 ? t.speed : 1));
  const lengths = recorded.map((len, i) => len / speeds[i]); // as played in the joined video
  const inputs = [];
  const chains = [];
  let pairs = "";
  takes.forEach((t, i) => {
    inputs.push("-i", t.video);
    if (t.audio) inputs.push("-i", t.audio);
    else inputs.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo");
    const len = recorded[i].toFixed(3);
    const speed = speeds[i];
    const fast = speed !== 1;
    // freezeAt: the picture holds its frame from there to the end of the take (the sound runs on).
    const freeze = t.freezeAt > 0 && t.freezeAt < recorded[i] - 0.02
      ? `trim=0:${t.freezeAt.toFixed(3)},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${(recorded[i] - t.freezeAt).toFixed(3)},`
      : "";
    chains.push(`[${2 * i}:v]${freeze}setpts=${fast ? `(PTS-STARTPTS)/${speed}` : "PTS-STARTPTS"}[v${i}]`);
    chains.push(`[${2 * i + 1}:a]aresample=48000,apad,atrim=0:${len},asetpts=PTS-STARTPTS${fast ? `,atempo=${speed}` : ""}[a${i}]`);
    pairs += `[v${i}][a${i}]`;
  });
  chains.push(`${pairs}concat=n=${takes.length}:v=1:a=1[v][a]`);

  const video = path.join(outDir, "joined.mp4");
  const audio = path.join(outDir, "joined.wav");
  await ffmpeg([
    ...inputs, "-filter_complex", chains.join(";"),
    "-map", "[v]", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "16", "-pix_fmt", "yuv420p", video,
    "-map", "[a]", "-c:a", "pcm_s16le", audio,
  ]);
  const seconds = lengths.reduce((a, b) => a + b, 0);
  // Kill times move by the length of the takes before them.
  const killTimes = [];
  const killTicks = []; // the demo tick of each of those kills (null when unknown)
  const killReplay = []; // true for kills shown in a replay shot (no slow motion there)
  const timeline = []; // which demo ticks each stretch of the joined video shows (for subtitles)
  let offset = 0;
  takes.forEach((t, i) => {
    const ticks = alignedTicks(t);
    (t.killTimes ?? []).forEach((k, j) => {
      killTimes.push(offset + Math.min(k / speeds[i], lengths[i]));
      killTicks.push(ticks[j]);
      killReplay.push(t.replay === true);
    });
    for (const p of t.timeline ?? []) timeline.push({ ...p, at: offset + p.at / speeds[i], speed: p.speed * speeds[i] });
    offset += lengths[i];
  });
  log(`joined ${takes.length} kill moments into ${seconds.toFixed(1)}s`);
  return { video, audio, seconds, killTimes, killTicks, killReplay, timeline };
}

/** A recording's kill ticks, one per kill time (null where unknown, e.g. kill times guessed from the end). */
function alignedTicks(rec) {
  const times = rec.killTimes ?? [];
  const ticks = Array.isArray(rec.killTicks) && rec.killTicks.length === times.length ? rec.killTicks : [];
  return times.map((_, i) => ticks[i] ?? null);
}

/**
 * Kill counter: when each kill's badge appears in the prepared video, and its number (1 = first kill
 * of the play). A kill shown twice (killcam, replays) is only counted the first time.
 * kills: [{ time (seconds into the recording), tick }] in the order they were recorded.
 */
export function counterMoments(kills, pieces) {
  const known = kills.filter((k) => k.tick !== null);
  const order = [...new Set(known.map((k) => k.tick))].sort((a, b) => a - b);
  const seen = new Set();
  const out = [];
  let guess = 0;
  for (const k of [...kills].sort((a, b) => a.time - b.time)) {
    let n;
    if (k.tick === null) n = ++guess;
    else {
      if (seen.has(k.tick)) continue;
      seen.add(k.tick);
      n = order.indexOf(k.tick) + 1;
    }
    out.push({ at: mapTime(pieces, k.time), n });
  }
  return out;
}

/** Finished video file -> when each kill happens in it (seconds). Filled by finish(). */
export const videoKills = new Map();

/**
 * When each kill happens in the joined video. parts: [{ length, kills }] in play order (the intro and end
 * screen have no kills); overlap: seconds two neighbours share during a transition.
 */
export function killMarks(parts, overlap = 0) {
  const out = [];
  let start = 0;
  for (const { length, kills } of parts) {
    for (const k of kills) if (k >= 0 && k <= length) out.push(Math.round((start + k) * 10) / 10);
    start += length - overlap;
  }
  return out.sort((a, b) => a - b);
}

/** What finish() and killMarks() need to know about each prepared part: when its kills land (seconds). */
export const partInfo = new Map();

/**
 * Scales/crops one recording to the output size and frame rate and adds the slow-motion moments.
 * Highlite Reel options also apply here: speed ramps, motion blur, color grade, black bars and the
 * player name tag (extra = { segment, index, total, workDir } for the tag).
 */
export async function prepareSegment(rec, options, outFile, video, extra = {}) {
  const vertical = options?.format === "9:16";
  const [w, h] = video.out;
  const frame = vertical
    ? `crop=ih*9/16:ih,scale=${w}:${h}`
    : `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`;
  // The recording has more frames than the video (see recordFps): each piece is slowed down first and
  // only then brought to the video's frame rate, so slow motion shows real frames instead of repeats.
  const recFps = (await frameRate(rec.video)) ?? video.fps;
  const motionBlur = options?.motionBlur === true;
  // Size, crop and grade come after that, on the fewer frames of the video.
  const look = [`fps=${video.fps}`, frame, "setsar=1", "format=yuv420p", gradeFilter(options)].filter(Boolean).join(",");

  const inputs = ["-i", rec.video];
  if (rec.audio) inputs.push("-i", rec.audio);
  else inputs.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo");

  const total = await duration(rec.video);
  const ticks = alignedTicks(rec);
  const knownKills = (rec.killTimes ?? [])
    .map((time, i) => ({ time, tick: ticks[i], replay: rec.killReplay?.[i] === true }))
    .filter((k) => k.time <= total);
  const known = knownKills.map((k) => k.time);
  const kills = known.length > 0 ? known : [Math.max(0, total - POST_ROLL_SECONDS)];
  // Replay shots ("My POV + replays") play at their own steady speed: slow motion only on the player's kills.
  const slowKills = knownKills.some((k) => k.replay) ? knownKills.filter((k) => !k.replay).map((k) => k.time) : kills;
  const pieces = speedPieces(slowKills, slowMotionMode(options), options?.speedRamp === true, total);

  // Name tag over the first seconds (a failure only drops the tag).
  const bar = letterboxBar(options, w, h);
  let tag = null;
  if (options?.nameTags && extra.segment && extra.workDir) {
    try {
      tag = await nameTagPicture(extra.segment, extra.index ?? 0, extra.total ?? 1, bar,
        path.join(extra.workDir, `tag-${(extra.index ?? 0) + 1}.png`), video.out);
      inputs.push("-loop", "1", "-framerate", String(video.fps), "-t", String(NAME_TAG.end + 0.5), "-i", tag);
    } catch (e) {
      log(`name tag skipped: ${e.message}`);
      tag = null;
    }
  }

  // Kill counter badges (a failure only drops them).
  const counters = [];
  if (options?.killCounter) {
    try {
      const pics = new Map();
      const counterInputs = [];
      const moments = counterMoments(knownKills.length > 0 ? knownKills : kills.map((time) => ({ time, tick: null })), pieces);
      for (const m of moments) {
        if (!pics.has(m.n)) {
          const dir = extra.workDir ?? path.dirname(outFile);
          pics.set(m.n, await killCountPicture(m.n, path.join(dir, `killcount-${m.n}-${w}x${h}.png`), video.out));
        }
        const { show, fadeIn, fadeOut } = KILL_COUNT;
        counterInputs.push("-loop", "1", "-framerate", String(video.fps), "-t", (m.at + show + 0.1).toFixed(3), "-i", pics.get(m.n));
        counters.push({ ...m, fadeIn, fadeOut, show });
      }
      inputs.push(...counterInputs);
    } catch (e) {
      log(`kill counter skipped: ${e.message}`);
      counters.length = 0;
    }
  }

  const parts = [];
  if (pieces.length > 0) {
    // Cut the clip into pieces that each play at their own speed: normal, fast, slow, ..., normal.
    const n = pieces.length;
    const range = (p) => (p.to === null ? `${p.from.toFixed(3)}` : `${p.from.toFixed(3)}:${p.to.toFixed(3)}`);
    parts.push(`[0:v]split=${n}${pieces.map((_, i) => `[sv${i}]`).join("")}`);
    parts.push(`[1:a]aresample=48000,asplit=${n}${pieces.map((_, i) => `[sa${i}]`).join("")}`);
    pieces.forEach((p, i) => {
      const pts = p.speed === 1 ? "PTS-STARTPTS" : `(PTS-STARTPTS)/${p.speed}`;
      const sound = pieceAudio(p, i === 0, i === n - 1);
      parts.push(`[sv${i}]trim=${range(p)},setpts=${pts},${toVideoFps(recFps, p.speed, video.fps, motionBlur)}[pv${i}]`);
      parts.push(`[sa${i}]atrim=${range(p)},asetpts=PTS-STARTPTS${sound ? `,${sound}` : ""}[pa${i}]`);
    });
    // fps= again after the join keeps the file at one constant frame rate (players and Instagram
    // handle that better than a changing one).
    parts.push(`${pieces.map((_, i) => `[pv${i}][pa${i}]`).join("")}concat=n=${n}:v=1:a=1[vj][a]`);
    parts.push(`[vj]${look}[vs]`);
  } else {
    parts.push(`[0:v]${toVideoFps(recFps, 1, video.fps, motionBlur)},${look}[vs]`, "[1:a]aresample=48000[a]");
  }
  let cur = "[vs]";
  // Hit flash and camera shake on every kill shown (replays included).
  const hit = options?.hitFx ? hitFxFilter(kills.map((k) => mapTime(pieces, k)), video.out) : "";
  if (hit) {
    parts.push(`${cur}${hit}[vh]`);
    cur = "[vh]";
  }
  if (tag) {
    const { start, end, fade } = NAME_TAG;
    parts.push(`[2:v]format=rgba,scale=${w}:${h},fade=t=in:st=${start}:d=${fade}:alpha=1,fade=t=out:st=${(end - fade).toFixed(2)}:d=${fade}:alpha=1[tag]`);
    parts.push(`${cur}[tag]overlay=0:0:eof_action=pass,format=yuv420p[vt]`);
    cur = "[vt]";
  }
  const firstCounter = tag ? 3 : 2;
  counters.forEach((c, i) => {
    const out = `[c${i}]`;
    parts.push(`[${firstCounter + i}:v]format=rgba,scale=${w}:${h},fade=t=in:st=${c.at.toFixed(3)}:d=${c.fadeIn}:alpha=1,` +
      `fade=t=out:st=${(c.at + c.show - c.fadeOut).toFixed(3)}:d=${c.fadeOut}:alpha=1${out}`);
    parts.push(`${cur}${out}overlay=0:0:eof_action=pass,format=yuv420p[vc${i}]`);
    cur = `[vc${i}]`;
  });
  // CSHighlite brand mark over the whole play (a failure only drops it).
  if (extra.workDir) {
    try {
      const hud = !options?.hideHud;
      const mark = await watermarkPicture(hud, bar, path.join(extra.workDir, `watermark-v2-${w}x${h}-${hud ? "hud" : "clean"}-${bar}.png`), video.out);
      const idx = firstCounter + counters.length;
      inputs.push("-loop", "1", "-framerate", String(video.fps), "-t", (total / 0.3 + 5).toFixed(3), "-i", mark);
      parts.push(`[${idx}:v]format=rgba,scale=${w}:${h}[wm]`);
      parts.push(`${cur}[wm]overlay=0:0:eof_action=pass,format=yuv420p[vw]`);
      cur = "[vw]";
    } catch (e) {
      log(`watermark skipped: ${e.message}`);
    }
  }
  // Voice chat subtitles (a failure only drops them). The file is read from workDir (cwd below), so
  // no Windows path has to be escaped inside the filter.
  let subs = null;
  if (extra.workDir) {
    try {
      subs = await makeSubtitles({ rec, segment: extra.segment, options, pieces, size: video.out, bar, workDir: extra.workDir, index: extra.index ?? 0 });
    } catch (e) {
      log(`subtitles skipped: ${e.message}`);
    }
  }
  parts.push(`${cur}${barsFilter(bar) || "null"}${subs ? `,subtitles=${subs}` : ""}[v]`);

  // Slowed pieces play longer, fast ones shorter.
  const added = pieces.filter((p) => p.to !== null).reduce((s, p) => s + (p.to - p.from) / p.speed - (p.to - p.from), 0);

  await ffmpeg([
    ...inputs,
    "-filter_complex", parts.join(";"),
    "-map", "[v]", "-map", "[a]", "-t", (total + added + 1).toFixed(3),
    ...encoderArgs(video), ...AUDIO_ARGS, "-shortest", outFile,
  ], subs ? extra.workDir : undefined);
  partInfo.set(outFile, {
    lastKill: mapTime(pieces, Math.max(...kills)),
    // Only kills we really know the time of: they become the marks on the website's video player.
    kills: knownKills.length > 0 ? counterMoments(knownKills, pieces).map((m) => m.at) : [],
  });
  return outFile;
}

/** A still picture as a video part (intro card, end screen), in the same format as the others. */
export async function imageClip(png, seconds, outFile, video) {
  const [w, h] = video.out;
  const secs = String(seconds);
  await ffmpeg([
    "-loop", "1", "-framerate", String(video.fps), "-t", secs, "-i", png,
    "-f", "lavfi", "-t", secs, "-i", "anullsrc=r=48000:cl=stereo",
    "-filter_complex", `[0:v]scale=${w}:${h},fps=${video.fps},setsar=1,format=yuv420p,fade=t=in:st=0:d=0.4[v]`,
    "-map", "[v]", "-map", "1:a", ...encoderArgs(video), ...AUDIO_ARGS, "-shortest", outFile,
  ]);
  return outFile;
}

// Transitions between the plays of a Highlite Reel, as FFmpeg xfade names (cut = none).
const XFADES = { flash: "fadewhite", fade: "fade", whip: "hblur", zoom: "zoomin", slide: "smoothleft" };

/**
 * Joins prepared segments (Highlite Reel), adds music and writes the final MP4.
 * With beatSync, every cut is moved onto a beat of the music (parts are only ever shortened).
 * Music ducks under the game sound so shots stay loud.
 */
export async function finish(parts, options, outFile, workDir, video) {
  let joined = parts[0];
  const transition = XFADES[options?.transition] ? options.transition : "cut";
  const music = findMusic(options?.music);

  if (parts.length > 1 && music && options?.beatSync) {
    parts = await syncToBeat(parts, music, transition === "cut" ? 0 : TRANSITION_SECONDS, workDir);
  }

  try {
    videoKills.set(outFile, killMarks(
      await Promise.all(parts.map(async (p) => ({ length: await duration(p), kills: partInfo.get(p)?.kills ?? [] }))),
      transition === "cut" ? 0 : TRANSITION_SECONDS,
    ));
  } catch (e) {
    log(`kill marks skipped: ${e.message}`);
  }

  if (parts.length > 1) {
    joined = path.join(workDir, "joined.mp4");
    if (transition === "cut") {
      const list = path.join(workDir, "parts.txt");
      fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n"));
      await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", joined]);
    } else {
      const kind = XFADES[transition];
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
        ...encoderArgs(video), ...AUDIO_ARGS, joined]);
    }
  }

  if (music) {
    const total = await duration(joined);
    const fadeStart = Math.max(0, total - 1.5).toFixed(3);
    // The game sound pushes the music down while it's loud (shots), then lets it back up.
    const duck = options?.duck === false
      ? `[1:a]volume=0.55,afade=t=out:st=${fadeStart}:d=1.5[m];[0:a]volume=0.8[g];[g][m]amix=inputs=2:duration=first:dropout_transition=0[a]`
      : `[1:a]volume=0.6,afade=t=out:st=${fadeStart}:d=1.5[m0];[0:a]volume=0.85,asplit[g][sc];` +
        `[m0][sc]sidechaincompress=threshold=0.04:ratio=6:attack=5:release=350[m];` +
        `[g][m]amix=inputs=2:duration=first:dropout_transition=0[a]`;
    await ffmpeg([
      "-i", joined, "-stream_loop", "-1", "-i", music,
      "-filter_complex", duck,
      "-map", "0:v", "-map", "[a]", "-c:v", "copy", ...AUDIO_ARGS, "-movflags", "+faststart", outFile,
    ]);
  } else {
    if (options?.music && options.music !== "none") log(`music "${options.music}" not found in music/, skipping it`);
    await ffmpeg(["-i", joined, "-c", "copy", "-movflags", "+faststart", outFile]);
  }
  return outFile;
}

/** Shortens parts so each cut lands on a beat of the music. */
async function syncToBeat(parts, music, overlap, workDir) {
  const beat = await detectBeat(music);
  if (!beat) return parts;
  const lengths = await Promise.all(parts.map(duration));
  const info = parts.map((p, i) => ({
    length: lengths[i],
    lastKill: partInfo.get(p)?.lastKill ?? null,
    // The end screen is last: its own end doesn't need a beat.
    beatSync: i < parts.length - 1,
  }));
  const wanted = beatLengths(info, beat, overlap);
  const out = [];
  for (const [i, p] of parts.entries()) {
    if (lengths[i] - wanted[i] < 0.02) {
      out.push(p);
      continue;
    }
    const cut = path.join(workDir, `beat-${i + 1}.mp4`);
    await ffmpeg(["-i", p, "-t", wanted[i].toFixed(3), "-c", "copy", cut]);
    partInfo.set(cut, partInfo.get(p));
    out.push(cut);
  }
  const moved = wanted.filter((w, i) => lengths[i] - w >= 0.02).length;
  log(`beat sync: moved ${moved} of ${parts.length - 1} cuts onto the beat`);
  return out;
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

/**
 * Video end screen: the player's FACEIT level and ELO, then the CSHighlite ad.
 * Draws endscreen/endscreen.html in headless Edge/Chrome, then turns the picture into a short clip
 * in the same size, frame rate and codecs as the highlight parts so it can be joined after them.
 * Returns the clip path, or null when there is no end screen or no browser.
 */
export async function endScreen(outro, options, outFile, workDir, video) {
  if (!outro || !(Number(outro.seconds) > 0)) return null;
  if (!config.browserExe) {
    log("no Edge or Chrome found (set BROWSER_EXE in .env), skipping the end screen");
    return null;
  }
  const vertical = options?.format === "9:16";
  const [w, h] = video.out;
  // endscreen.html is laid out for Full HD; other sizes zoom it so text stays sharp, not stretched.
  const [pageW, pageH] = vertical ? [1080, 1920] : [1920, 1080];
  const zoom = Math.min(w, h) / 1080;
  const png = path.join(workDir, "endscreen.png");
  const page = pathToFileURL(path.join(ROOT, "endscreen", "endscreen.html")).href;
  const hash = encodeURIComponent(JSON.stringify({ ...outro, vertical }));
  try {
    await run(config.browserExe, [
      "--headless=new", "--disable-gpu", "--hide-scrollbars", `--force-device-scale-factor=${zoom}`,
      "--no-first-run", "--no-default-browser-check",
      `--user-data-dir=${path.join(config.workDir, "browser-profile")}`,
      `--window-size=${pageW},${pageH}`, "--virtual-time-budget=5000", `--screenshot=${png}`, `${page}#${hash}`,
    ], { timeout: 60000 });
  } catch (e) {
    throw new Error(`end screen screenshot failed: ${e.message}`);
  }
  if (!fs.existsSync(png)) throw new Error("end screen screenshot was not created");

  const secs = String(outro.seconds);
  await ffmpeg([
    "-loop", "1", "-framerate", String(video.fps), "-t", secs, "-i", png,
    "-f", "lavfi", "-t", secs, "-i", "anullsrc=r=48000:cl=stereo",
    "-filter_complex", `[0:v]scale=${w}:${h},fps=${video.fps},setsar=1,format=yuv420p,fade=t=in:st=0:d=0.4[v]`,
    "-map", "[v]", "-map", "1:a", ...encoderArgs(video), ...AUDIO_ARGS, "-shortest", outFile,
  ]);
  log(`end screen: ${outro.nickname ?? "player"}, level ${outro.level ?? "?"}, ${secs}s`);
  return outFile;
}

/** Telegram lets bots send files of at most 50 MB. Returns the final video itself when it is small enough,
 *  otherwise a re-encoded copy aimed at about 46 MB (same size and frame rate, lower bitrate). */
export const TELEGRAM_LIMIT = 48 * 1024 * 1024;
export async function telegramCopy(final, outFile) {
  if (fs.statSync(final).size <= TELEGRAM_LIMIT) return final;
  const seconds = Math.max(1, await duration(final));
  const audioKbps = 128;
  const videoKbps = Math.max(300, Math.floor((46 * 1024 * 1024 * 8) / seconds / 1000) - audioKbps);
  const rate = `${videoKbps}k`;
  const video = config.videoEncoder === "h264_nvenc"
    ? ["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "cbr", "-b:v", rate, "-maxrate", rate, "-bufsize", `${videoKbps * 2}k`]
    : ["-c:v", "libx264", "-preset", "veryfast", "-b:v", rate, "-maxrate", rate, "-bufsize", `${videoKbps * 2}k`];
  await ffmpeg(["-i", final, ...video, "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", `${audioKbps}k`, "-movflags", "+faststart", outFile]);
  const size = fs.statSync(outFile).size;
  if (size > 49 * 1024 * 1024) throw new Error(`Telegram copy is still ${(size / 1e6).toFixed(1)} MB`);
  return outFile;
}
