/**
 * Camera plans: which tick ranges to record, and through whose eyes.
 *
 *   "pov"     the player who made the highlight (default; recorded as before, not planned here)
 *   "enemy"   each kill through the eyes of the player who dies: from 3 s before to just after
 *   "killcam" the player's POV, and after each kill (or quick burst of kills) a short replay
 *             of it from each victim's eyes
 *   "replays" the player's whole POV first, uninterrupted; after the last kill, every kill again
 *             from the eyes of the player who died
 *
 * A shot is { startTick, endTick, pov, killTicks }: pov = in-game name to spectate,
 * killTicks = kills shown in that shot (for slow motion).
 */

const ENEMY_BEFORE = 3; // seconds of the victim's view before they die (enemy camera)
const REPLAY_BEFORE = 2.5; // the same for a killcam replay
// Kept after the death in a shot through the victim's eyes. Once the victim is dead CS2 cuts to its own
// third-person death camera (and, if the kill ended the round, the round-end panel), so the picture
// freezes on the moment of death (FREEZE_AT) and only the sound runs on for the rest of this time.
const AFTER_DEATH = 1.5;
const REPLAY_AFTER_DEATH = 1.5;
const FREEZE_AT = 0.05; // the hit itself is still shown
export const ENEMY_POV_SPEED = 1.1; // shots through an enemy's eyes play this much faster
const CUT_AFTER_KILL = 0.3; // the player's view keeps running this long before the replay
const BURST_GAP = 1.5; // kills closer than this are shown together, then replayed together
const MIN_SHOT = 0.3; // shorter pieces of the player's view are dropped

export const CAMERAS = ["pov", "enemy", "killcam", "replays"];

const AFTER_LAST_KILL = 0.5; // seconds kept after the enemy dies before a piece of the player's view ends

/**
 * The highlight with each of its windows ending 0.5 s after the last kill in it, so the video does not
 * run on after the enemy dies (the camera moving to the next player, the player walking away, round end).
 * Windows without a kill and highlights without kill ticks are left as they are.
 */
export function trimAfterKills(segment, tickRate = 64) {
  const kills = (Array.isArray(segment.killTicks) ? segment.killTicks : []).filter((t) => Number.isFinite(t));
  if (kills.length === 0) return segment;
  const keep = Math.round(AFTER_LAST_KILL * tickRate);
  const cut = ([a, b]) => {
    const inside = kills.filter((t) => t >= a && t <= b);
    return inside.length ? [a, Math.min(b, Math.max(...inside) + keep)] : [a, b];
  };
  const parts = Array.isArray(segment.parts) ? segment.parts.filter((p) => p?.length === 2 && p[1] > p[0]) : [];
  if (parts.length > 0) {
    const trimmed = parts.map(cut);
    return { ...segment, parts: trimmed, endTick: Math.max(...trimmed.map((p) => p[1])) };
  }
  const [, endTick] = cut([segment.startTick, segment.endTick]);
  return { ...segment, endTick };
}

/** The player's kills with known victims, in order: [{ tick, victim }]. */
export function knownKills(segment) {
  const ticks = Array.isArray(segment.killTicks) ? segment.killTicks : [];
  const victims = Array.isArray(segment.killVictims) ? segment.killVictims : [];
  if (ticks.length === 0 || ticks.length !== victims.length) return [];
  return ticks
    .map((tick, i) => ({ tick, victim: (victims[i] ?? "").trim() }))
    .filter((k) => k.victim)
    .sort((a, b) => a.tick - b.tick);
}

/** The highlight's tick windows: segment.parts, or one window from startTick to endTick. */
function windowsOf(segment) {
  const parts = Array.isArray(segment.parts) ? segment.parts.filter((p) => p?.length === 2 && p[1] > p[0]) : [];
  return parts.length > 0 ? parts.map(([a, b]) => [a, b]) : [[segment.startTick, segment.endTick]];
}

/**
 * Shots for the enemy or killcam camera, or null when the plain POV recording should be used
 * (camera "pov", or the victims of this highlight are unknown).
 */
export function planShots(segment, camera, tickRate = 64) {
  if (camera !== "enemy" && camera !== "killcam" && camera !== "replays") return null;
  const kills = knownKills(segment);
  if (kills.length === 0) return null;
  const s = (seconds) => Math.round(seconds * tickRate);

  if (camera === "enemy") {
    return kills.map((k) => ({
      startTick: Math.max(0, k.tick - s(ENEMY_BEFORE)),
      endTick: k.tick + s(AFTER_DEATH),
      pov: k.victim,

      freezeTick: k.tick + s(FREEZE_AT),
      killTicks: [k.tick],
    }));
  }

  // Replays: the player's windows as they are, then each kill from its victim's eyes.
  if (camera === "replays") {
    const me = segment.playerName;
    const shots = windowsOf(segment).map(([w0, w1]) => ({
      startTick: w0,
      endTick: w1,
      pov: me,
      killTicks: kills.filter((k) => k.tick >= w0 && k.tick <= w1).map((k) => k.tick),
    }));
    for (const k of kills) {
      shots.push({
        startTick: Math.max(0, k.tick - s(REPLAY_BEFORE)),
        endTick: k.tick + s(REPLAY_AFTER_DEATH),
        pov: k.victim,

        freezeTick: k.tick + s(FREEZE_AT),
        killTicks: [k.tick],
      });
    }
    return shots;
  }

  // Killcam: walk through the player's windows; after each burst of kills, replay them.
  const me = segment.playerName;
  const shots = [];
  for (const [w0, w1] of windowsOf(segment)) {
    const inWindow = kills.filter((k) => k.tick >= w0 && k.tick <= w1);
    const bursts = [];
    for (const k of inWindow) {
      const last = bursts[bursts.length - 1];
      if (last && k.tick - last[last.length - 1].tick <= s(BURST_GAP)) last.push(k);
      else bursts.push([k]);
    }
    let cursor = w0;
    for (const burst of bursts) {
      const cut = Math.min(w1, burst[burst.length - 1].tick + s(CUT_AFTER_KILL));
      if (cut - cursor >= s(MIN_SHOT)) {
        shots.push({ startTick: cursor, endTick: cut, pov: me, killTicks: burst.map((k) => k.tick) });
      }
      for (const k of burst) {
        shots.push({
          startTick: Math.max(0, k.tick - s(REPLAY_BEFORE)),
          endTick: k.tick + s(AFTER_DEATH),
          pov: k.victim,

          freezeTick: k.tick + s(FREEZE_AT),
          killTicks: [k.tick],
        });
      }
      cursor = cut;
    }
    if (w1 - cursor >= s(MIN_SHOT)) shots.push({ startTick: cursor, endTick: w1, pov: me, killTicks: [] });
  }
  return shots;
}
