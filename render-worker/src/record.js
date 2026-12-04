import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { log } from "./log.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** HLAE settings, sent once after CS2 starts. HLAE runs its own copy of FFmpeg (tools/hlae/ffmpeg). */
export async function setupRecording(cs2) {
  await cs2.run(
    `mirv_streams settings add ffmpeg cshl "-c:v libx264 -preset ultrafast -crf 16 -pix_fmt yuv420p {QUOTE}{AFX_STREAM_PATH}\\video.mp4{QUOTE}"`,
  );
  await cs2.run(`mirv_streams record fps ${config.fps}`);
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

export async function recordSegment(cs2, segment, outDir, options, tickRate = 64) {
  fs.mkdirSync(outDir, { recursive: true });
  const start = segment.startTick + config.tickOffset;
  const end = segment.endTick + config.tickOffset;
  const seconds = (end - start) / tickRate;

  log(`recording round ${segment.round} (${segment.label}), ticks ${start}-${end}, ${seconds.toFixed(1)}s`);
  await cs2.run(`mirv_streams record name "${outDir}"`);
  await cs2.run("mirv_cmd clear");
  await cs2.run(`mirv_cmd addAtTick ${start} mirv_streams record start`);
  await cs2.run(`mirv_cmd addAtTick ${end} mirv_streams record end`);
  await cs2.run(`mirv_cmd addAtTick ${end} demo_pause`);
  await cs2.run(`mirv_cmd addAtTick ${end} echo CSHL_SEGMENT_DONE`);

  // Jump half a second early so the camera has settled when recording starts.
  await cs2.run(`demo_gototick ${Math.max(0, start - Math.round(tickRate / 2))} 0 1`);
  await sleep(2000);
  // CS2 demos pick the POV with spec_player <name|slot> (there is no lock-by-account-id command).
  // Quotes and semicolons would break the console command, so they're removed.
  if (!segment.playerName) throw new Error(`No player name for Steam ID ${segment.steamId}; can't pick the POV`);
  await cs2.run(`spec_player "${segment.playerName.replace(/[";]/g, "")}"`);
  await applyVoice(cs2, segment, options);
  await sleep(500);

  const done = cs2.waitForOutput(/CSHL_SEGMENT_DONE/, Math.max(120, seconds * 8) * 1000);
  await cs2.run("demo_resume");
  await done;

  const video = await waitForFile(outDir, ".mp4");
  const audio = findFile(outDir, ".wav");
  log(`segment recorded: ${video}`);
  return { video, audio, seconds };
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

/** HLAE's FFmpeg keeps writing for a moment after recording ends: wait until the file stops growing. */
async function waitForFile(dir, ext) {
  let last = -1;
  for (let i = 0; i < 120; i++) {
    const file = findFile(dir, ext);
    const size = file ? fs.statSync(file).size : -1;
    if (file && size > 0 && size === last) return file;
    last = size;
    await sleep(1000);
  }
  throw new Error(`HLAE did not produce a ${ext} file in ${dir}. See the CS2 console log for details.`);
}
