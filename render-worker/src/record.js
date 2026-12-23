import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { duration, joinTakes } from "./edit.js";
import { log } from "./log.js";
import { CAMERAS, ENEMY_POV_SPEED, planShots } from "./shots.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The highlight detector keeps 3 s after the last kill and 1 s after the others (HighlightDetector).
const POST_ROLL_SECONDS = 3;
const AFTER_KILL_SECONDS = 1;
// CS2's observer modes: 0 none, 1 fixed, 2 in-eye (first person), 3 chase, 4 roaming, 5 directed.
const SPEC_MODE_IN_EYE = 2;

/** HLAE settings, sent once after CS2 starts. HLAE runs its own copy of FFmpeg (tools/hlae/ffmpeg). */
export async function setupRecording(cs2, fps = config.fps) {
  // High-quality intermediate file: it is cut and encoded again later. NVENC: constant quality 16 at the
  // fastest preset; x264: ultrafast CRF 16 (CPU, slower recording).
  const codec = config.recordEncoder === "h264_nvenc"
    ? "-c:v h264_nvenc -preset p1 -tune hq -rc constqp -qp 16"
    : "-c:v libx264 -preset ultrafast -crf 16";
  await cs2.run(
    `mirv_streams settings add ffmpeg cshl "${codec} -pix_fmt yuv420p {QUOTE}{AFX_STREAM_PATH}\\video.mp4{QUOTE}"`,
  );
  await cs2.run(`mirv_streams record fps ${fps}`);
  cs2.recordFps = fps; // more frames take longer to record: the waits below scale with it
  await cs2.run("mirv_streams record screen enabled 1");
  await cs2.run("mirv_streams record screen settings cshl");
  await cs2.run("mirv_streams record startMovieWav 1");
  // Hide CS2's demo playback bar (time, tick, round, Quit) so it isn't recorded.
  // Only takes effect for demos loaded afterwards.
  await cs2.run("demo_ui_mode 0");
  // Hide the build/version text in the bottom-left corner.
  await cs2.run("r_show_build_info 0");
}

export async function loadDemo(cs2, demoPath) {
  log(`loading ${path.basename(demoPath)}`);
  // CS2 goes in game, shows a loading screen, then goes in game again once the demo is loaded.
  const loaded = cs2.waitForOutput(/LOADINGSCREEN -> CSGO_GAME_UI_STATE_INGAME/, 300000);
  cs2.send(`playdemo "${demoPath}"`);
  await loaded;
  // Give the console a moment: right after loading it is flooded with messages.
  await sleep(config.demoLoadMs);
  await cs2.run("demo_pause", 120000);
}

export async function applyView(cs2, options) {
  const hideHud = !!options?.hideHud;
  const killfeed = options?.killfeed !== false;
  await cs2.run(`cl_drawhud ${hideHud && !killfeed ? 0 : 1}`);
  await cs2.run(`cl_draw_only_deathnotices ${hideHud && killfeed ? 1 : 0}`);
  // The round-end panel (VICTORY banner, player cards, damage report) is not part of the HUD above.
  await cs2.run(`cl_disable_round_end_report ${hideHud ? 1 : 0}`).catch(() => {});
  await cs2.run(`mirv_deathmsg lifetime ${killfeed ? "default" : 0}`).catch(() => {});
}

/**
 * Records one highlight from the already loaded demo.
 * Starts and stops at exact demo ticks with HLAE's mirv_cmd, then waits for the video file.
 */
/**
 * Voice chat in the clip. CS2 plays back the voices of the player slots set in
 * tv_listen_voice_indices (slots 0-31) and tv_listen_voice_indices_h (32-63); -1 means everyone.
 * "team" (default) plays what the recorded player heard: their own team.
 */
async function applyVoice(cs2, segment, options) {
  const mode = options?.voice ?? "team";
  let low = 0;
  let high = 0;
  if (mode === "all" || (mode === "team" && !segment.voiceSlots?.length)) {
    low = -1;
    high = -1;
  } else if (mode === "team") {
    for (const slot of segment.voiceSlots) {
      if (slot >= 0 && slot < 32) low |= 1 << slot;
      else if (slot >= 32 && slot < 64) high |= 1 << (slot - 32);
    }
  }
  await cs2.run("voice_modenable 1");
  await cs2.run(`tv_listen_voice_indices ${low}`);
  await cs2.run(`tv_listen_voice_indices_h ${high}`);
}

/** The player CS2's camera follows now: the last "Added TrueView prediction for player slot N (name)". */
function followed(cs2) {
  const all = [...cs2.buffer.matchAll(/Added TrueView prediction for player slot \d+ \(([^)\n]*)\)/g)];
  return all.length ? all[all.length - 1][1] : null;
}

/**
 * Makes sure the camera follows `name`: waits a moment for CS2 to report the switch, then, if it
 * follows someone else, steps through the players with spec_next (at most `tries` steps).
 */
async function ensurePov(cs2, name, tries) {
  for (let i = 0; i < 3 && followed(cs2) !== name; i++) await sleep(250);
  if (followed(cs2) === name) return true;
  log(`camera: spec_player did not switch to ${name} (follows ${followed(cs2) ?? "?"}), stepping through the players`);
  for (let i = 0; i < tries; i++) {
    await cs2.run("spec_next");
    await cs2.run(`spec_mode ${SPEC_MODE_IN_EYE}`);
    for (let k = 0; k < 4 && followed(cs2) !== name; k++) await sleep(150);
    if (followed(cs2) === name) {
      log(`camera: found ${name} with spec_next`);
      return true;
    }
  }
  return false;
}

export async function recordSegment(cs2, segment, outDir, options, tickRate = 64) {
  fs.mkdirSync(outDir, { recursive: true });
  const start = segment.startTick + config.tickOffset;
  const end = segment.endTick + config.tickOffset;
  const seconds = (end - start) / tickRate;

  const who = segment.pov && segment.pov !== segment.playerName ? `, POV ${segment.pov}` : "";
  log(`recording round ${segment.round} (${segment.label}), ticks ${start}-${end}, ${seconds.toFixed(1)}s${who}`);
  await cs2.run(`mirv_streams record name "${outDir}"`);
  await cs2.run("mirv_cmd clear");
  await cs2.run(`mirv_cmd addAtTick ${start} mirv_streams record start`);
  await cs2.run(`mirv_cmd addAtTick ${end} mirv_streams record end`);
  await cs2.run(`mirv_cmd addAtTick ${end} demo_pause`);
  await cs2.run(`mirv_cmd addAtTick ${end} echo CSHL_SEGMENT_DONE`);
  // CS2 only really switches the camera once the demo plays: a switch made while paused after a jump
  // can show the previous player for the first second. Switch again just before recording starts.
  // (mirv_cmd can't pass quotes, so this needs a name without spaces; the switches below still run.)
  const pov = segment.pov || segment.playerName;
  if (!pov) throw new Error(`No player name for Steam ID ${segment.steamId}; can't pick the POV`);
  const name = pov.replace(/[";]/g, "");
  const settle = Math.round(tickRate / 4);
  // spec_player reads a name that starts with a digit ("13KotAkbas13") as a player number (#13), so
  // it switches to nobody, or to the wrong player. Such names are found with spec_next instead (see
  // ensurePov), which needs a few seconds of play before recording starts.
  const numeric = /^\d/.test(name);
  if (/^\S+$/.test(name) && !numeric) {
    await cs2.run(`mirv_cmd addAtTick ${start - settle} spec_player ${name}`);
    await cs2.run(`mirv_cmd addAtTick ${start - settle} spec_mode ${SPEC_MODE_IN_EYE}`);
  }

  // Jump a second early so the camera has settled when recording starts.
  await cs2.run(`demo_gototick ${Math.max(0, start - tickRate * (numeric ? 6 : 1))} 0 1`);
  await sleep(2000);
  // CS2 demos pick the POV with spec_player <name|slot> (there is no lock-by-account-id command).
  // Quotes and semicolons would break the console command, so they're removed.
  // segment.pov: someone else to follow (an enemy camera shot); otherwise the highlight's player.
  // The demo's auto-director would switch to whoever it finds interesting: keep it off.
  await cs2.run("spec_autodirector 0");
  // First person (in-eye). After a jump CS2 keeps the camera mode it had, and when the player of the
  // previous shot died it was left in the death / chase camera, so replays showed a third-person view.
  const follow = async () => {
    await cs2.run(`spec_player "${name}"`);
    await cs2.run(`spec_mode ${SPEC_MODE_IN_EYE}`);
  };
  await follow();
  await applyVoice(cs2, segment, options);
  await sleep(500);

  // HLAE records about 10-15 frames a second, so the wait follows the number of frames to record
  // (motion blur and slow motion record more, see recordFps), with room for a slow PC.
  const frames = seconds * (cs2.recordFps ?? config.fps);
  const done = cs2.waitForOutput(/CSHL_SEGMENT_DONE/, Math.max(180, frames / 6) * 1000);
  await cs2.run("demo_resume");
  // Once more now that the demo plays (recording starts a second of play later).
  await follow();
  // Check CS2 really follows that player; if not, step through the players until it does.
  // Only for names starting with a digit: other names switch fine, and a name the console writes a little
  // differently (symbols, emoji) must not make it step away from the right player.
  if (numeric && !(await ensurePov(cs2, name, 14))) log(`camera: could not switch to ${name}; this shot shows another player`);
  await cs2.alive(done);

  const video = await waitForFile(outDir, ".mp4");
  const audio = findFile(outDir, ".wav");
  log(`segment recorded: ${video}`);
  // Seconds into this recording at which the player's kills happen (the tick offset cancels out).
  // killTicks: the same kills as demo ticks (the kill counter counts each kill once, even when a
  // killcam shows it again).
  const killTicks = (segment.killTicks ?? []).filter((t) => t >= segment.startTick && t <= segment.endTick);
  const killTimes = killTicks.map((t) => (t - segment.startTick) / tickRate);
  // Which demo ticks this recording shows (for voice chat subtitles).
  const timeline = [{ at: 0, startTick: segment.startTick, endTick: segment.endTick, tickRate, speed: 1 }];
  return { video, audio, seconds, killTimes, killTicks, timeline };
}

/**
 * Records a highlight. If the backend sent several tick windows (segment.parts: only the
 * moments around each kill), each window is recorded separately and joined with hard cuts.
 */
export async function recordHighlight(cs2, segment, outDir, options, tickRate = 64) {
  // Enemy POV / killcam: record the planned shots, each through its own player's eyes.
  const camera = CAMERAS.includes(options?.camera) ? options.camera : "pov";
  const shots = planShots(segment, camera, tickRate);
  if (camera !== "pov" && !shots) {
    log(`round ${segment.round}: victims unknown (highlight found before they were stored), using the player's POV`);
  }
  if (shots) {
    log(`round ${segment.round} (${segment.label}): ${camera} camera, ${shots.length} shots`);
    const takes = [];
    for (const [i, shot] of shots.entries()) {
      // A replay shows a moment again: its voices were already heard, so they are off there.
      const again = camera === "replays" && shot.pov !== segment.playerName;
      const take = await recordSegment(cs2, { ...segment, ...shot }, path.join(outDir, `shot-${i + 1}`), again ? { ...options, voice: "off" } : options, tickRate);
      // Through a victim's eyes: the picture stops at the death (see FREEZE_AT in shots.js).
      if (shot.freezeTick) take.freezeAt = Math.max(0, (shot.freezeTick - shot.startTick) / tickRate);
      // Shots through an enemy's eyes play a little faster. Replays after the player's POV keep that
      // speed all the way (no slow motion on them: the player's own kills already had it).
      if (shot.pov !== segment.playerName) {
        take.speed = ENEMY_POV_SPEED;
        if (camera === "replays") take.replay = true;
      }
      takes.push(take);
    }
    return joinTakes(takes, outDir);
  }

  const parts = Array.isArray(segment.parts) ? segment.parts.filter((p) => p?.length === 2 && p[1] > p[0]) : [];
  const known = Array.isArray(segment.killTicks) && segment.killTicks.length > 0;
  if (parts.length < 2) {
    const rec = await recordSegment(cs2, segment, outDir, options, tickRate);
    // Highlights found before kill ticks were stored: only the last kill is known (3 s before the end).
    if (!known) rec.killTimes = [Math.max(0, rec.seconds - POST_ROLL_SECONDS)];
    return rec;
  }

  log(`round ${segment.round} (${segment.label}): ${parts.length} kill moments`);
  const takes = [];
  for (const [i, [startTick, endTick]] of parts.entries()) {
    const take = await recordSegment(cs2, { ...segment, startTick, endTick }, path.join(outDir, `cut-${i + 1}`), options, tickRate);
    // Without kill ticks: each window ends 1 s after a kill, the last one 3 s after.
    if (!known) take.killTimes = [Math.max(0, take.seconds - (i === parts.length - 1 ? POST_ROLL_SECONDS : AFTER_KILL_SECONDS))];
    takes.push(take);
  }
  return joinTakes(takes, outDir);
}

function findFile(dir, ext) {
  let best = null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(ext)) continue;
    const full = path.join(entry.parentPath, entry.name);
    if (!best || fs.statSync(full).mtimeMs > fs.statSync(best).mtimeMs) best = full;
  }
  return best;
}

/**
 * HLAE's FFmpeg keeps writing for a while after recording ends (at 120 fps it can lag behind),
 * and an MP4 can only be read once its index is written at the very end. Wait until the file
 * stops growing and, for videos, until FFprobe can read it.
 */
async function waitForFile(dir, ext) {
  let last = -1;
  let lastError = null;
  // High frame rate recordings (slow motion) can keep HLAE's FFmpeg busy for minutes.
  for (let i = 0; i < 300; i++) {
    const file = findFile(dir, ext);
    const size = file ? fs.statSync(file).size : -1;
    if (file && size > 0 && size === last) {
      if (ext !== ".mp4") return file;
      try {
        await duration(file);
        return file;
      } catch (e) {
        lastError = e; // not finished yet: keep waiting
      }
    }
    last = size;
    await sleep(1000);
  }
  if (lastError) throw new Error(`HLAE's recording never finished: ${lastError.message}`);
  throw new Error(`HLAE did not produce a ${ext} file in ${dir}. See the CS2 console log for details.`);
}
