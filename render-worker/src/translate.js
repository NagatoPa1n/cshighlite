// Decides what was said in each voice clip and translates it. With ANTHROPIC_API_KEY in .env, Claude does both at once
// (writeDown): it knows the game's slang and sees every version Whisper heard. Without a key, or when Claude fails
// (no credit, network), Google Translate's free web endpoint translates (translateLines).
import { config } from "./config.js";
import { placeNames } from "./callouts.js";
import { log } from "./log.js";

/**
 * clips: [{ name, team, versions: [{ heard, text, p }] }] in the order they were said. language: "English" etc., or null
 * to keep the language spoken. Returns one text per clip (null: nothing understandable), or null when Claude can't be used.
 */
export async function writeDown(clips, { map, language }) {
  if (!config.anthropicKey) return null;
  const said = clips.map((c, i) => ({
    n: i + 1,
    player: c.name ?? "?",
    team: c.team ?? "?",
    heard: c.versions.map((v) => ({ as: v.heard === "auto" ? `auto (${v.language || "?"})` : v.heard, text: v.text, sure: v.p == null ? null : Number(v.p.toFixed(2)) })),
  }));
  const prompt = `You write subtitles for the voice chat of a Counter-Strike 2 match on ${map || "an unknown map"}.
A speech recognizer listened to every clip several times: as Russian, as English, and guessing the language itself. Its versions are below, with how sure it was (0-1). It often mishears short, shouted callouts and writes ordinary words that only sound like them.

For each clip, work out what the player really said:
- Players say very short calls: a place, a number of enemies, a grenade, a gun, "low", "clear", "nobody", "nice", swearing. They mix Russian and English callouts in one sentence.
- Think of the sound, not the spelling. All versions are attempts at the same sound; a CS2 call that sounds like them is more likely than an odd ordinary sentence.
- Only write what the sound supports. Never add information. Keep it as short as what was said.
- If a version already makes sense in the game, keep it word for word, in the language it was heard in ("Connector, more mid" stays exactly that). If no version makes sense and no call sounds like it, use null. A wrong subtitle is worse than none.
- Player names can be called too: ${[...new Set(clips.map((c) => c.name).filter(Boolean))].join(", ") || "-"}.
- Places on this map, with other ways to say them: ${placeNames(map).join("; ")}.
- Numbers before a place are enemies there.

${language
    ? `Then write each line in ${language}, the way players who speak it would say it in the game (usual callouts, not word-for-word).`
    : "Write each line in the language that was spoken: Russian in Cyrillic, English in Latin letters. Do not translate."}
Reply with only a JSON array of exactly ${clips.length} items, in order: a string for each clip, or null.

${JSON.stringify(said)}`;
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": config.anthropicKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: config.translateModel,
        max_tokens: 8000,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(90000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    const text = (data.content ?? []).map((c) => c.text ?? "").join("");
    const out = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
    if (!Array.isArray(out) || out.length !== clips.length) throw new Error("answer has a different number of lines");
    log(`subtitles: Claude (${config.translateModel}) used ${data.usage?.input_tokens ?? "?"} + ${data.usage?.output_tokens ?? "?"} tokens`);
    return out.map((s) => (typeof s === "string" && s.trim() ? s.trim() : null));
  } catch (e) {
    log(`subtitles: Claude failed (${e.message}), using Whisper's surest version`);
    return null;
  }
}

/** The lines translated into `code` ("en" / "ru" / "uz"), same order and count, or null if not possible. */
export async function translateLines(lines, code) {
  return withGoogle(lines, code, "");
}

// Free, no key: the endpoint Google's own translate widgets use. One request per line (a few per part).
async function withGoogle(lines, to, from) {
  try {
    return await Promise.all(lines.map((line) => googleLine(line, to, from)));
  } catch (e) {
    log(`subtitles: free translation failed (${e.message}), keeping the original language`);
    return null;
  }
}

async function googleLine(text, to, from) {
  if (!text.trim()) return text;
  const res = await fetch("https://translate.googleapis.com/translate_a/single?client=gtx&dt=t" +
    `&sl=${encodeURIComponent(from || "auto")}&tl=${encodeURIComponent(to)}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body: new URLSearchParams({ q: text }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  // [[["translated part", "original part", ...], ...], ...]: one entry per sentence.
  const out = (data?.[0] ?? []).map((s) => s?.[0] ?? "").join("").trim();
  if (!out) throw new Error("empty answer");
  return out;
}
