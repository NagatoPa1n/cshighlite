// Translates subtitle lines. Whisper can only translate into English, so this is used for other
// languages (Russian). With ANTHROPIC_API_KEY in .env, Claude translates (it knows gaming slang best);
// without a key, or when Claude fails (no credit, network), Google Translate's free web endpoint is used.
import { config } from "./config.js";
import { log } from "./log.js";

/**
 * Returns the lines translated into `language` (e.g. "Russian", code "ru"), same order and count,
 * or null if not possible. `from` is the spoken language Whisper found ("" if unknown).
 */
export async function translateLines(lines, language, code, from = "") {
  if (config.anthropicKey) {
    const out = await withClaude(lines, language);
    if (out) return out;
  }
  return withGoogle(lines, code, from);
}

async function withClaude(lines, language) {
  const prompt =
    `Translate these Counter-Strike 2 voice chat lines into ${language}. Keep gaming slang, callouts (КТ is a place on the map, the CT side: write it CT), ` +
    "map places and player names as players would say them. Reply with only a JSON array of strings, " +
    `one per input line, in the same order (${lines.length} lines).\n\n${JSON.stringify(lines)}`;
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
        max_tokens: 4000,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    const text = (data.content ?? []).map((c) => c.text ?? "").join("");
    const json = text.slice(text.indexOf("["), text.lastIndexOf("]") + 1);
    const out = JSON.parse(json);
    if (!Array.isArray(out) || out.length !== lines.length) throw new Error("answer has a different number of lines");
    return out.map((s) => String(s));
  } catch (e) {
    log(`subtitles: Claude translation failed (${e.message}), trying the free translator`);
    return null;
  }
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
