// Translates subtitle lines with Claude (Anthropic API) when ANTHROPIC_API_KEY is set in .env.
// Whisper can only translate into English, so this is used for other languages (Russian).
import { config } from "./config.js";
import { log } from "./log.js";

/** Returns the lines translated into `language`, same order and count, or null if not possible. */
export async function translateLines(lines, language) {
  if (!config.anthropicKey) {
    log(`subtitles: no ANTHROPIC_API_KEY in .env, keeping the original language instead of ${language}`);
    return null;
  }
  const prompt =
    `Translate these Counter-Strike 2 voice chat lines into ${language}. Keep gaming slang, callouts, ` +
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
    log(`subtitles: translation failed (${e.message}), keeping the original language`);
    return null;
  }
}
