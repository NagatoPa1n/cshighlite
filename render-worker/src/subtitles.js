// Voice chat subtitles: Whisper (whisper.cpp) writes down what players say (their clean voice out of the
// demo, see voice.js; else the recording's game sound), each line gets the
// name of the player who was talking at that moment (from the parser's voice data), and the lines are
// burned into the video as an .ass subtitle file.
//
// options.subtitles: "off" (default) | "original" | "en" / "ru" / "uz" (written down in the language spoken,
//                    then translated by Claude, or by free Google Translate without a key)
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { mapTime } from "./cinematic.js";
import { config } from "./config.js";
import { log } from "./log.js";
import { translateLines } from "./translate.js";
import { demoVoice, voiceInRecording } from "./voice.js";
import { fixCallouts } from "./callouts.js";
import { hideSwearing } from "./profanity.js";

const run = promisify(execFile);
const MODES = ["original", "en", "ru", "uz"];
// Modes translated after Whisper: code -> name for Claude. English too: Whisper's own translation (-tr)
// drops short callouts ("кт", "найс", "шорт") and merges the rest into one line.
const TRANSLATED = { en: "English", ru: "Russian", uz: "Uzbek (Latin script)" };
const T_COLOR = "#E8B04B";
const CT_COLOR = "#5AA9FF";

export function subtitlesWanted(options) {
  return MODES.includes(options?.subtitles) && options?.voice !== "off";
}

/** Can this PC make subtitles? (whisper-cli and a model in place) */
export function whisperReady() {
  return !!config.whisperExe && fs.existsSync(config.whisperExe) && fs.existsSync(config.whisperModel);
}

/**
 * Writes the subtitle file for one prepared part and returns its file name (inside workDir), or null.
 * rec: the recording (its audio is transcribed); segment: the highlight (voice = who talked when);
 * pieces: the speed pieces of the part, so lines move with slow motion; size: [w, h]; bar: black bar height.
 */
export async function makeSubtitles({ rec, segment, options, pieces, size, bar, workDir, index }) {
  if (!subtitlesWanted(options)) return null;
  if (!whisperReady()) {
    log("subtitles skipped: whisper-cli or its model is missing (see README: Subtitles)");
    return null;
  }
  const mode = options.subtitles;
  const base = path.join(workDir, `sub-${index + 1}`);
  const wav = `${base}.wav`;

  // Whisper only hears speech, joined with short silences: on the whole recording it "hears" words in
  // gunfire, loops on one phrase and guesses the language from the shooting.
  // Best: the players' clean voice out of the demo, one speaker at a time (who said it is known).
  // Else: the moments someone's mic was on, cut out of the recording's game sound (who = whose mic was on).
  // Old replays without voice data: the whole recording.
  let windows = null;
  let source = "demo voice";
  const demo = await demoVoice(segment);
  if (demo) windows = await voiceInRecording(demo, segment, rec, options);
  let talk = null;
  if (!windows) {
    source = "game sound";
    // Voice sits in the middle frequencies; cutting the rest makes gunfire quieter for Whisper.
    const { stdout: pcm } = await run(config.ffmpeg, [
      "-hide_banner", "-loglevel", "error", "-i", rec.audio ?? rec.video,
      "-af", "highpass=f=150,lowpass=f=4000,dynaudnorm", "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-",
    ], { encoding: "buffer", maxBuffer: 512 * 1024 * 1024 });
    const total = pcm.length / 2 / RATE;
    talk = speakers(segment, rec, options);
    windows = (talk ? speechWindows(talk, total) : [{ from: 0, to: total }]).map((w) => ({
      pcm: pcm.subarray(Math.floor(w.from * RATE) * 2, Math.floor(w.to * RATE) * 2),
      places: [{ from: w.from, to: w.to, speed: 1, offset: 0, seconds: w.to - w.from }],
    }));
  }
  if (windows.length === 0) {
    log(`subtitles: nobody audible talked in part ${index + 1}`);
    return null;
  }
  fs.writeFileSync(wav, speechOnly(windows));

  // A few seconds of speech are too little to tell the language (Russian came out as Czech): once a
  // part of this video had enough, the later parts use its language.
  const speech = windows.reduce((s, w) => s + w.seconds, 0);
  const known = jobLanguage.get(workDir);
  const args = [
    "-m", config.whisperModel, "-f", wav, "-l", known?.language ?? "auto", "-ojf", "-of", base, "-np",
    // No text carried from one piece to the next (stops "это не а это не а ..." loops), no [music]-style tokens.
    "-mc", "0", "-sns",
    // One word per segment (-ml 1, split on words): the words are then put back together per voice
    // piece. Without it Whisper wrote all pieces of a part as one line, given to the first speaker.
    "-ml", "1", "-sow",
  ];
  try {
    await transcribe(args);
  } catch (e) {
    log(`subtitles skipped: whisper failed: ${(e.stderr || e.message).toString().trim().split("\n").slice(-2).join(" ")}`);
    return null;
  }
  let out;
  try {
    out = JSON.parse(fs.readFileSync(`${base}.json`, "utf8"));
  } catch {
    log("subtitles skipped: whisper wrote no JSON");
    return null;
  }
  const language = out?.result?.language ?? "";
  if (!known && language && speech >= LANGUAGE_SECONDS) jobLanguage.set(workDir, { language });
  let lines = toLines(byWindow(segments(out), windows), windows);

  // Who said it: with demo voice, the speaker of the piece; with the game sound, the player whose mic
  // was on for most of the line.
  if (source === "game sound" && talk) lines = lines.map((l) => ({ ...l, ...speakerOf(l, talk) }));
  if (source === "demo voice" || talk) lines = lines.filter((l) => l.name);
  lines = dropRepeats(lines.sort((a, b) => a.from - b.from));
  if (lines.length === 0) {
    log(`subtitles: nothing said in part ${index + 1}`);
    return null;
  }

  // Callouts written the way players know them ("кт" -> "КТ") before any translation, so they survive it.
  if (language === "ru") lines = lines.map((l) => ({ ...l, text: fixCallouts(l.text, segment?.mapName) }));
  if (TRANSLATED[mode] && language !== mode) {
    const texts = await translateLines(lines.map((l) => l.text), TRANSLATED[mode], mode, language);
    if (texts) lines = lines.map((l, i) => ({ ...l, text: texts[i] || l.text }));
    // Russian callout spellings a translator left as they were: English players write them in Latin letters.
    if (mode === "en") lines = lines.map((l) => ({ ...l, text: l.text.replace(/(?<![\p{L}\p{N}])КТ(?![\p{L}\p{N}])/gu, "CT").replace(/(?<![\p{L}\p{N}])СИ ТИ(?![\p{L}\p{N}])/gu, "CT spawn") }));
  }
  // Russian subtitles from speech in another language: callouts written the Russian way too.
  if (mode === "ru" && language !== "ru") {
    lines = lines.map((l) => ({ ...l, text: fixCallouts(l.text, segment?.mapName) }));
  }

  // Swear words with one letter hidden ("с*ка"): see profanity.js.
  lines = lines.map((l) => ({ ...l, text: hideSwearing(l.text) }));

  // Slow motion stretches the part: move the lines with it.
  lines = lines.map((l) => ({ ...l, from: mapTime(pieces, l.from), to: mapTime(pieces, l.to) }));
  lines = spread(lines);
  const file = `${base}.ass`;
  fs.writeFileSync(file, toAss(lines, size, bar));
  log(`subtitles: ${lines.length} line(s) in part ${index + 1} from ${source} (${language || "?"} → ${mode})`);
  return path.basename(file);
}

/* ---------- speech-only audio for Whisper ---------- */

const RATE = 16000; // Whisper's sample rate
const PAD_BEFORE = 0.3; // voice packets and the sound heard in the recording don't line up to the frame
const PAD_AFTER = 0.5;
const JOIN_GAP = 0.6; // mic stretches closer than this are one piece
const SILENCE = 2.0; // silence put between pieces: Whisper starts a new line for each
const LEAD = 0.3; // silence before each piece, so a short word at its very start is not clipped
// Each piece is raised to this level: quiet mics ("кт" said softly) were too quiet for Whisper. Not to
// full scale: very loud audio makes Whisper write as if shouted (ALL CAPS, words run together).
const TARGET_PEAK = 0.5;
const MAX_GAIN = 12;
const MAX_LINE_SECONDS = 6;
const LINE_CHARS = 48;
const LANGUAGE_SECONDS = 6; // speech needed before a part's detected language is trusted for the next parts
/** Language found for each job (by its work folder). */
const jobLanguage = new Map();

/** Stretches of the recording (seconds) when an audible player talked: [{ from, to }], merged and padded. */
export function speechWindows(talk, total) {
  const sorted = talk
    .map((s) => ({ from: Math.max(0, s.from - PAD_BEFORE), to: Math.min(total, s.to + PAD_AFTER) }))
    .filter((s) => s.to > s.from)
    .sort((a, b) => a.from - b.from);
  const out = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s.from - last.to <= JOIN_GAP) last.to = Math.max(last.to, s.to);
    else out.push({ ...s });
  }
  return out.filter((w) => w.to - w.from >= 0.4);
}

/**
 * WAV (16 kHz mono) with only the windows' sound (each window's pcm), silence between them.
 * Sets each window's `at` (where it starts in that WAV) and `seconds` (its length).
 */
function speechOnly(windows) {
  const silence = Buffer.alloc(Math.round(SILENCE * RATE) * 2);
  const lead = Buffer.alloc(Math.round(LEAD * RATE) * 2);
  const chunks = [];
  let at = 0;
  for (const w of windows) {
    w.at = at + LEAD;
    w.seconds = w.pcm.length / 2 / RATE;
    chunks.push(lead, louder(w.pcm), silence);
    at += LEAD + w.seconds + SILENCE;
  }
  const data = Buffer.concat(chunks);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); // PCM
  head.writeUInt16LE(1, 22); // mono
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

/** Index of the window a stretch of the WAV belongs to: the one it overlaps most, else the nearest. */
function windowOf(s, windows) {
  let best = -1;
  let bestScore = -Infinity;
  windows.forEach((w, i) => {
    const overlap = Math.min(s.to, w.at + w.seconds) - Math.max(s.from, w.at);
    const score = overlap > 0 ? overlap : -Math.min(Math.abs(s.from - (w.at + w.seconds)), Math.abs(w.at - s.to));
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/** Whisper's words joined back into one segment per voice piece (words keep their order). */
export function byWindow(segs, windows) {
  const out = [];
  let lastWin = -1;
  for (const s of segs) {
    const win = windowOf(s, windows);
    const prev = out[out.length - 1];
    if (prev && win === lastWin) {
      prev.text = `${prev.text} ${s.text}`.replace(/\s+([.,!?…])/g, "$1");
      prev.to = Math.max(prev.to, s.to);
      prev.ps.push(s.p);
    } else {
      out.push({ ...s, ps: [s.p] });
    }
    lastWin = win;
  }
  return out
    .map(({ ps, ...s }) => {
      const known = ps.filter((p) => p != null);
      return { ...s, p: known.length ? known.reduce((a, b) => a + b, 0) / known.length : null };
    })
    .filter(heardWell);
}

/** A copy of 16-bit PCM raised so its loudest sample reaches TARGET_PEAK (at most MAX_GAIN times). */
function louder(pcm) {
  const n = Math.floor(pcm.length / 2);
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i * 2)));
  if (peak < 50) return pcm; // silence: nothing to raise
  const gain = Math.min(MAX_GAIN, (TARGET_PEAK * 32767) / peak);
  if (gain <= 1.05) return pcm;
  const out = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(pcm.readInt16LE(i * 2) * gain))), i * 2);
  }
  return out;
}

/** Whisper's lines with their times in the speech-only WAV: [{ text, from, to }]. */
export function segments(out) {
  return (out?.transcription ?? [])
    .map((s) => ({ text: String(s.text ?? "").trim(), from: (s.offsets?.from ?? 0) / 1000, to: (s.offsets?.to ?? 0) / 1000, p: sure(s) }))
    .filter((s) => s.text && s.to >= s.from);
}

/** How sure Whisper was of a segment: the mean probability of its text tokens (full JSON, -ojf), or null. */
function sure(seg) {
  const ps = (Array.isArray(seg.tokens) ? seg.tokens : [])
    .filter((t) => typeof t.p === "number" && !/^\[_|^<\|/.test(String(t.text ?? "")))
    .map((t) => t.p);
  return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : null;
}

const UNSURE = 0.4; // a one-word line Whisper was less sure of than this is dropped
// 4+ consonants in a row after the first letter: not a word ("атбтрюпи"). At the start it can be one
// ("взгляд", "встречать"), so that is allowed.
const NO_WORD = /(?<=\p{L})[бвгджзйклмнпрстфхцчшщbcdfghjklmnpqrstvwxz]{4,}/iu;

/**
 * One-word lines nobody could make out ("атбтрюпи": not even the players knew) are dropped: shown, they
 * look like a mistake. Only single words: short real lines ("хорош", "2 кт") are kept.
 */
export function heardWell(seg) {
  const words = seg.text.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  if (words.length !== 1) return true;
  const word = words[0].replace(/[^\p{L}]/gu, "");
  // A callout ("шорт", "кт") is kept even when Whisper wasn't sure: it is short and said fast.
  if (fixCallouts(word, "") !== word) return true;
  if (NO_WORD.test(word)) return false;
  return !(seg.p != null && seg.p < UNSURE && word.length > 2);
}

/**
 * Gives each of Whisper's lines to the window it was said in: the one it overlaps most (the long
 * silences between windows make Whisper start a new line for each). Then the line is shown at every
 * place that window plays in the recording (a killcam replay shows a moment again; a cut can show only
 * part of a clip). Demo voice plays at normal speed in the WAV but at the recording's speed in the
 * video (enemy POV shots run a little faster). Long lines are cut in two or more, one after the other.
 */
export function toLines(segs, windows) {
  const lines = [];
  for (const s of segs) {
    let best = -1;
    let bestScore = -Infinity;
    windows.forEach((w, i) => {
      const overlap = Math.min(s.to, w.at + w.seconds) - Math.max(s.from, w.at);
      // No overlap (a line put in the silence): the nearest window, as a negative score.
      const score = overlap > 0 ? overlap : -Math.min(Math.abs(s.from - (w.at + w.seconds)), Math.abs(w.at - s.to));
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    if (best < 0) continue;
    const win = windows[best];
    const text = clean(s.text);
    if (!text) continue;
    // Seconds into the window; a line that spills into the silence is kept inside it.
    const relFrom = Math.min(win.seconds, Math.max(0, s.from - win.at));
    const relTo = Math.max(relFrom, Math.min(win.seconds, s.to - win.at));
    const who = win.name ? { name: win.name, team: win.team } : {};
    for (const p of win.places) {
      if (relTo < p.offset - 0.15 || relFrom > p.offset + p.seconds + 0.15) continue; // not in this part of it
      const speed = p.speed > 0 ? p.speed : 1;
      const from = p.from + Math.max(0, relFrom - p.offset) / speed;
      const to = Math.min(p.to, p.from + Math.min(p.seconds, relTo - p.offset) / speed, from + MAX_LINE_SECONDS);
      const parts = splitText(text);
      const step = Math.max(to - from, 0) / parts.length;
      parts.forEach((t, k) => lines.push({ from: from + k * step, to: from + (k + 1) * step, text: t, ...who }));
    }
  }
  return lines;
}

/** Text cut at word boundaries into pieces of at most LINE_CHARS characters. */
function splitText(text) {
  const out = [];
  let cur = "";
  for (const word of text.split(" ")) {
    if (cur && cur.length + 1 + word.length > LINE_CHARS) {
      out.push(cur);
      cur = word;
    } else {
      cur = cur ? `${cur} ${word}` : word;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/* ---------- cleaning Whisper's text ---------- */

// Whole lines Whisper makes up from noise (it learned them from video subtitles), lower case, no punctuation.
const HALLUCINATIONS = [
  "thank you for watching", "thanks for watching", "please subscribe", "subscribe to my channel", "like and subscribe",
  "subtitles by", "amara org", "спасибо за просмотр", "продолжение следует", "субтитры", "редактор субтитров",
  "субтитры сделал", "dimatorzok", "игорь негода", "благодарю за внимание",
];

const norm = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

/** Whisper's markers for silence and sounds are not speech; loops and made-up lines go too. */
export function clean(text) {
  let t = String(text ?? "").replace(/[♪♫]/g, "").replace(/\s+/g, " ").trim();
  if (!t || /^[[(].*[\])]$/.test(t)) return "";
  t = unglue(normalCase(t));
  // "- Go. - Go." (Whisper writing one phrase as a dialogue): dashes off, then repeats out below.
  t = t.replace(/(^|\s)-\s+/g, "$1").trim();
  // The same sentence twice in a row: once.
  const sentences = t.split(/(?<=[.!?…])\s+/);
  t = sentences.filter((s, i) => i === 0 || norm(s) !== norm(sentences[i - 1])).join(" ");
  // A few words looping ("это не а это не а это не а"): once.
  t = t.replace(/(\S+(?:\s+\S+){0,5}?)(?:[\s,.]+\1){2,}/giu, "$1").trim();
  const n = norm(t);
  if (!n || HALLUCINATIONS.some((h) => n.includes(h))) return "";
  return t;
}

const MAX_ON_SCREEN = 2; // lines shown at once; more people talking at once wait their turn
const MIN_LINE = 1.0; // seconds a line stays at least (longer lines longer, see spread)

/**
 * Several players talking at the same moment gave a stack of four lines for under a second. Each line
 * now stays long enough to read (about 0.06 s a letter, 1-3.5 s), at most two at once; a later one
 * waits until a place is free (never more than 2 s late).
 */
export function spread(lines) {
  const out = [];
  for (const l of [...lines].sort((a, b) => a.from - b.from)) {
    const need = Math.min(3.5, Math.max(MIN_LINE, l.text.length * 0.06));
    let from = l.from;
    const showing = out.filter((o) => o.to > from).sort((a, b) => a.to - b.to);
    if (showing.length >= MAX_ON_SCREEN) from = showing[showing.length - MAX_ON_SCREEN].to;
    if (from - l.from > 2) continue; // too late to still belong to what is on screen
    out.push({ ...l, from, to: Math.max(l.to, from + need) });
  }
  return out;
}

/**
 * Whisper writes a line it hears as shouted in capitals ("ДАЙ МЕНЕ ПАСЬКО"): written normally, with a
 * capital first letter. Callouts are put back in capitals afterwards (fixCallouts).
 */
export function normalCase(t) {
  const letters = t.match(/\p{L}/gu) ?? [];
  const upper = letters.filter((c) => c !== c.toLowerCase()).length;
  if (letters.length < 4 || upper / letters.length < 0.7) return t;
  const low = t.toLowerCase();
  return low.replace(/\p{L}/u, (c) => c.toUpperCase());
}

// Callouts Whisper runs together with the word after them ("бконзапушёл" = "б кон запушёл",
// "конадин" = "кон один"): a space is put back. Site letter + place, place + what happened there.
const GLUED = [
  // The site letter split off is the site ("Б кон"), so it is written as a capital.
  [/(?<![\p{L}\p{N}])([аб])(?=(кон|мид|шорт|лонг|рамп|сайт|кт|тир|апс|запуш|пуш|выш|ид[уё]т|плент|двое|один|адин|трое))/giu, (m, site) => `${site.toUpperCase()} `],
  [/(?<![\p{L}\p{N}])(кон|мид|шорт|лонг|кт)(?=(запуш|пуш|выш|ид[уё]т|ид|один|адин|два|двое|трое|чисто))/giu, "$1 "],
  [/(?<![\p{L}\p{N}])адин(?![\p{L}\p{N}])/giu, "один"],
];

export function unglue(t) {
  let out = t;
  for (const [re, to] of GLUED) out = out.replace(re, to);
  return out;
}

/** The same text in back-to-back lines (Whisper repeating itself across pieces): keep the first. */
function dropRepeats(lines) {
  return lines
    .map((l) => ({ ...l, text: collapseRepeats(l.text) }))
    .filter((l, i, all) => i === 0 || norm(l.text) !== norm(all[i - 1].text) || l.from - all[i - 1].to > 3);
}

/**
 * Whisper sometimes loops inside one line: "это не а, это не а, это не а" -> "это не а".
 * A phrase of 2-6 words said twice or more in a row is kept once; one word only from 3 times on,
 * because "да да" or "Вода! Вода стоит!" is how people really talk.
 */
const SEP = "[\\s,.!?…-]+";
const WORD = "[\\p{L}\\p{N}'-]+";
const PHRASE_LOOP = new RegExp(`(?<![\\p{L}\\p{N}])((?:${WORD}\\s+){1,5}${WORD})(?:${SEP}\\1(?![\\p{L}\\p{N}]))+`, "giu");
const WORD_LOOP = new RegExp(`(?<![\\p{L}\\p{N}])(${WORD})(?:${SEP}\\1(?![\\p{L}\\p{N}])){2,}`, "giu");
export function collapseRepeats(text) {
  return String(text).replace(PHRASE_LOOP, "$1").replace(WORD_LOOP, "$1");
}

/**
 * Voice stretches in recording time: [{ name, team, from, to }]. Null when the backend sent none
 * (replays made before voice was recorded): then lines go without names.
 */
function speakers(segment, rec, options) {
  if (!Array.isArray(segment?.voice) || !Array.isArray(rec.timeline)) return null;
  // "My team" voice: only the player's team can be heard in the video.
  // The player's team: from their own voice, else the other team of someone they killed.
  const victimTeam = segment.voice.find((v) => v.team && (segment.killVictims ?? []).includes(v.name))?.team;
  const mine = segment.voice.find((v) => v.name === segment.playerName && v.team)?.team
    ?? (victimTeam === "T" ? "CT" : victimTeam === "CT" ? "T" : undefined);
  const out = [];
  for (const v of segment.voice) {
    if (options?.voice === "team" && mine && v.team && v.team !== mine) continue;
    for (const part of rec.timeline) {
      const a = Math.max(v.startTick, part.startTick);
      const b = Math.min(v.endTick, part.endTick);
      if (b < a) continue;
      out.push({
        name: v.name,
        team: v.team,
        from: part.at + (a - part.startTick) / part.tickRate / part.speed,
        to: part.at + (b - part.startTick) / part.tickRate / part.speed,
      });
    }
  }
  return out;
}

function speakerOf(line, talk) {
  let best = null;
  let bestOverlap = 0;
  for (const s of talk) {
    // A little slack: voice packets and Whisper's word times don't match to the frame.
    const overlap = Math.min(line.to, s.to + 0.3) - Math.max(line.from, s.from - 0.3);
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      best = s;
    }
  }
  return best ? { name: best.name, team: best.team } : { name: null, team: null };
}

/** Subtitle file: white text with a dark outline, the speaker's name in their team color. */
export function toAss(lines, [w, h], bar = 0) {
  const size = Math.round(Math.min(w, h) * 0.04);
  const marginV = Math.round(bar + Math.min(w, h) * (h > w ? 0.22 : 0.045));
  const head = [
    "[Script Info]", "ScriptType: v4.00+", `PlayResX: ${w}`, `PlayResY: ${h}`, "WrapStyle: 0", "ScaledBorderAndShadow: yes", "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Voice,Arial,${size},&H00FFFFFF,&H00FFFFFF,&H00101010,&H80000000,-1,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(size / 14))},1,2,${Math.round(w * 0.08)},${Math.round(w * 0.08)},${marginV},1`,
    "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const events = lines.map((l) => {
    const who = l.name ? `{\\c${assColor(l.team === "T" ? T_COLOR : l.team === "CT" ? CT_COLOR : "#FFFFFF")}}${escape(l.name)}:{\\c&H00FFFFFF&} ` : "";
    return `Dialogue: 0,${assTime(l.from)},${assTime(Math.max(l.to, l.from + 0.8))},Voice,,0,0,0,,${who}${escape(l.text)}`;
  });
  return [...head, ...events, ""].join("\r\n");
}

function assTime(s) {
  const cs = Math.max(0, Math.round(s * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const sec = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

/** "#RRGGBB" -> ASS "&H00BBGGRR&" */
function assColor(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex) ?? [null, "FF", "FF", "FF"];
  return `&H00${m[3]}${m[2]}${m[1]}&`.toUpperCase();
}

/** Braces start ASS override codes and a backslash starts a tag: keep them as plain text. */
function escape(text) {
  return String(text).replace(/\\/g, "\\​").replace(/[{}]/g, (c) => (c === "{" ? "(" : ")")).replace(/\n/g, " ");
}

/** GPU build first (seconds instead of half a minute per highlight); once it fails, the CPU build only. */
let gpuWhisperBroken = false;
async function transcribe(args) {
  const opts = { maxBuffer: 32 * 1024 * 1024, timeout: 10 * 60 * 1000 };
  if (!gpuWhisperBroken && config.whisperGpuExe && fs.existsSync(config.whisperGpuExe)) {
    try {
      await run(config.whisperGpuExe, args, opts);
      return;
    } catch (e) {
      gpuWhisperBroken = true;
      log(`GPU whisper failed, using the CPU build from now on: ${(e.stderr || e.message).toString().trim().split("\n").slice(-1)[0]}`);
    }
  }
  await run(config.whisperExe, args, opts);
}
