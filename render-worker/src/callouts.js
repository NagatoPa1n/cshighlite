// CS2 callouts in voice chat subtitles: Whisper hears them, but spells them every which way
// ("кон", "асайд", "хевен"). Each line's callouts are written the one way players expect.
//
// To add a callout: { say: "how it is written", heard: ["ways Whisper writes it", ...] }.
// "heard" is matched as whole words, any case; longer callouts go first ("андер палас" before "андер").

export const CALLOUTS = [
  { say: "АНДЕР ПЭЛАС", heard: ["андер пэлас", "андер палас", "андер пелас", "андерпалас", "андер-палас", "under palace"] },
  { say: "БИ МЕЙН", heard: ["би мейн", "би мэйн", "би-мейн", "бимейн", "б мейн", "бэ мейн", "b main", "b-main"] },
  { say: "А сайд", heard: ["а сайд", "а-сайд", "асайд", "эй сайд", "классайд", "класайд", "a сайд", "a side", "a-side"] },
  { say: "Б сайд", heard: ["б сайд", "б-сайд", "бсайд", "би сайд", "бэ сайд", "b сайд", "b side", "b-side"] },
  { say: "КОН", heard: ["кон"] },
  { say: "РАМП", heard: ["рамп", "рэмп", "ramp"] },
  { say: "ХЭВЕН", heard: ["хэвен", "хевен", "хейвен", "хэйвен", "хевэн", "heaven"] },
  { say: "КЕЙВ", heard: ["кейв", "кэйв", "cave"] },
  { say: "ДОР", heard: ["дор", "door"] },
  { say: "ПЭЛАС", heard: ["пэлас", "палас", "пелас", "palace"] },
  { say: "СТЭРС", heard: ["стэрс", "стерс", "стейрс", "стэйрс", "stairs"] },
  { say: "АНДЕР", heard: ["андер", "under"] },
  { say: "ШОРТ", heard: ["шорт", "short"] },
  { say: "Темпл", heard: ["темпл", "темпел", "temple"] },
  { say: "Плант", heard: ["плант", "плэнт", "plant"] },
];

// Callouts run together with the next word: Whisper writes a different, real word. Only fixed where
// that word can't be meant ("коня вышел" isn't Russian; "КОН, вышел" = "someone came out of connector").
// [pattern, replacement]: $1, $2... are the pattern's groups.
export const PHRASES = [
  [/(?<![\p{L}\p{N}])кон[яи]?[\s,]+(выш(?:ел|ла|ли|ло))(?![\p{L}\p{N}])/giu, "КОН, $1"],
];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// One pattern per callout; spaces and dashes inside may vary ("а сайд", "а  сайд", "а-сайд").
const PATTERNS = CALLOUTS.map(({ say, heard }) => ({
  say,
  re: new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${heard.map((h) => escapeRe(h).replace(/[ -]/g, "[\\s-]*")).join("|")})(?![\\p{L}\\p{N}])`,
    "giu",
  ),
}));

/** The line with its callouts written the usual way. */
export function fixCallouts(text) {
  let out = text;
  for (const [re, to] of PHRASES) out = out.replace(re, to);
  for (const { say, re } of PATTERNS) out = out.replace(re, say);
  return out;
}
