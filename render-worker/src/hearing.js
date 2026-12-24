// Writes down one short voice clip at a time. Players of one team mix languages and talk in callouts of two or
// three words. Whisper used to get all clips of a play as one sound and decided one language for all of it:
// Russian calls were then written as made-up English, and most clips were left out. Now every clip is its own
// file, heard as Russian and as English with that map's calls as a hint, as Russian without one (a hint can also
// mislead), and in whatever language Whisper finds. Which version is right is decided afterwards (translate.js: writeDown, else best()).
import fs from "node:fs";
import path from "node:path";
import { fixCallouts, fixMisheard, hints } from "./callouts.js";

const norm = (t) => String(t).toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

/** Coughs, laughs and breaths written as words. */
const NOISES = /^(ahem|hm+|uh+|um+|ah+|ha(ha)*|а+х*(ах)*м?|ах(ах)*|э+м?|хм+|м+)( |$)*$/;

/** With a hint and nothing clear to hear, Whisper reads the hint out: three or more of its words in the hint's order. */
export function isEcho(text, prompt) {
  const t = norm(text);
  return t.split(" ").length >= 3 && ` ${norm(prompt)} `.includes(` ${t} `);
}

const LATIN = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "j", з: "z", и: "i", й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "s", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "u", я: "a" };
/** A rough spelling of how a text sounds, the same for Russian and English: "Кар, молли" and "Car, molly" -> "karmoli". */
const sound = (text) => norm(text).replace(/[а-я]/g, (c) => LATIN[c] ?? "").replace(/ck|c(?!h)|q/g, "k").replace(/y/g, "i").replace(/w/g, "v").replace(/ph/g, "f")
  .replace(/[^a-z0-9]/g, "").replace(/(.)\1+/g, "$1");

/** How alike two texts sound, 0..1. */
export function alike(a, b) {
  const x = sound(a), y = sound(b);
  if (!x || !y) return 0;
  let row = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - row[y.length] / Math.max(x.length, y.length);
}

/**
 * files: WAV names inside workDir, one per clip. listen(file, language, prompt) gives { language, words } for one clip.
 * Returns per clip the different versions heard: [[{ heard: "ru" | "en" | "ru-plain" | "auto", language, text, p, from, to }]].
 */
export async function hear(files, { workDir, map, listen, clean }) {
  const all = [];
  for (const f of files) {
    const versions = [];
    const kept = {};
    for (const way of ["ru", "en", "ru-plain", "auto"]) {
      const lang = way.split("-")[0];
      const prompt = way === "ru" || way === "en" ? hints(map, lang) : "";
      const { language, words } = await listen(path.join(workDir, f), lang, prompt);
      const raw = words.map((w) => w.text).join(" ").replace(/\s+([.,!?…])/g, "$1");
      kept[way] = raw;
      const text = fixMisheard(clean(raw));
      if (!text || isEcho(text, prompt) || NOISES.test(norm(text))) continue;
      const ps = words.map((w) => w.p).filter((p) => p != null);
      versions.push({
        heard: way,
        language: language || (lang === "auto" ? "" : lang),
        raw,
        text,
        p: ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : null,
        from: words[0].from,
        to: words[words.length - 1].to,
      });
    }
    fs.writeFileSync(path.join(workDir, `${f}.json`), JSON.stringify(kept, null, 1)); // to look into mistakes later
    all.push(trusted(versions));
  }
  return all;
}

const HINTED = ["ru", "en"];
/**
 * A hint helps with "Кон нету", but on an unclear clip Whisper may just answer with a call that is like the hint. So a
 * version heard with a hint only counts when it sounds like something heard without one.
 */
export function trusted(versions) {
  const plain = versions.filter((v) => !HINTED.includes(v.heard));
  if (plain.length === 0) return [];
  const same = (v, o) => alike(v.raw, o.raw) >= 0.5 || alike(v.text, o.text) >= 0.5;
  const kept = versions.filter((v) => !HINTED.includes(v.heard) || plain.some((o) => same(v, o)));
  // "Поехали." is what Whisper likes to write when it hears nothing clear: one short version that no other pass
  // comes near is a guess, unless it is a call.
  return kept.filter((v) => v.text.split(" ").length > 2 || isCall(v.text) || versions.some((o) => o !== v && same(v, o)));
}

const CALL_WORDS = new Set(("connector con mid top more one two three four five last on in at a b ct t apps ramp short long site car molly flash smoke bomb low push fake clear nobody " +
  "jungle window palace market kitchen stairs heaven nice shot go " +
  "кон коннект коннектор мид топ еще один одна два двое три трое четыре последний на в а б бэ би кт апс апсы апсах рамп рампа рампе шорт шорте лонг лонге сайд кар молли молик " +
  "флеш флешка смок бомба лоу пуш фейк чисто нету нет никого джангл окно окне палас маркет кухня найс шот го").split(" "));
/** Only words of calls, at least one of them a place, grenade or the like: "Кон нету", "Connector, more mid". */
export function isCall(text) {
  const words = norm(text).split(" ").filter(Boolean);
  return words.length > 0 && words.every((w) => CALL_WORDS.has(w)) && (CALLS_EN.test(text) || CALLS_RU.test(text) || words.some((w) => w.length > 2));
}

/** A version that needs no thinking about: a whole call, heard clearly. Claude must not "improve" it. */
export function certain(versions) {
  return [...versions].filter((v) => isCall(v.text) && (v.p ?? 0) >= 0.6).sort((a, b) => b.p - a.p)[0] ?? null;
}

const CALLS_RU = /(?<![а-яё])(найс|нету|чисто|один|двое|трое|лоу)(?![а-яё])/i;
const CALLS_EN = /\b(connector|mid|apps|ramp|short|long|ct|site|car|molly|flash|smoke|bomb|low|push|fake|jungle|window|palace|market|kitchen|nice shot)\b/i;

/**
 * Without Claude: the version Whisper was surest of. Known callouts count for it; the free guess of the language
 * counts against it, because on a two-word clip that guess is often a random language.
 */
export function best(versions, map) {
  const calls = (t) => (/[а-яё]/i.test(t) ? CALLS_RU.test(t) || fixCallouts(t, map) !== t : CALLS_EN.test(t));
  // Heard the same with and without the hint: more likely right.
  const agreed = (v) => versions.some((o) => HINTED.includes(o.heard) !== HINTED.includes(v.heard) && norm(o.text) === norm(v.text));
  const score = (v) => (v.p ?? 0.3) + (calls(v.text) ? 0.4 : 0) + (agreed(v) ? 0.2 : 0) - (v.heard === "auto" ? 0.15 : 0);
  const top = [...versions].sort((a, b) => score(b) - score(a))[0];
  // Nothing convincing: no line at all rather than a made-up one.
  return top && score(top) >= 0.6 ? top : null;
}
