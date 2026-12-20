// Swear words in voice chat subtitles are shown with one letter of the swear part hidden ("сука" ->
// "с*ка", "заебал" -> "за*бал", "fuck" -> "f*ck"): everyone still knows what was said, but Instagram
// and TikTok don't hold the video back for swearing written out in full. Callouts and normal words
// ("хлеба", "небо", "сукно") stay as they are.

// [whole word (lower case), the swear part inside it]: the star goes into the swear part.
const SWEAR = [
  [/^(сук(а|и|у|е|ой|ою|ам|ами|ах|ин|ина|ины|ину|ой)?|сучк\p{L}*|сучар\p{L}*|сучь\p{L}*)$/u, /су[кч]/],
  [/^бля\p{L}*$/u, /бля/],
  [/^блат$/, /блат/], // how Whisper often writes "блять"
  [/(хуй|хуе|хуё|хуя|хуи|хую)/, /ху[йеёяию]/],
  [/пизд/, /пизд/],
  [/^(за|по|на|вы|от|отъ|у|до|при|раз|въ|с|съ)?[её]б(а|у|л|н|и|ё|о|ы|ь)/, /[её]б/],
  [/^долбо[её]б/, /[её]б/],
  [/^(мудак|мудил|муда)/, /муд/],
  [/^(пидор|пидар|пидр)/, /пид/],
  [/^гандон/, /гандон/],
  [/^залуп/, /залуп/],
  [/^шлюх/, /шлюх/],
  [/^(fuck|motherfuck)/, /fuck/],
  [/^shit/, /shit/],
  [/^bitch/, /bitch/],
  [/^cunt/, /cunt/],
  [/^dick$/, /dick/],
  [/^asshole/, /ass/],
  [/^bastard/, /bastard/],
  [/^jalab/, /jalab/],
  [/^qo['ʻ’]?taq/, /taq/],
];

const VOWELS = /[аеёиоуыэюяaeiouy]/i;

/** The word with the first vowel of its swear part (from `at`, `len` long) replaced by "*". */
function star(word, at, len) {
  // A part that starts with a vowel ("ёб") hides that vowel; else the first vowel after its first letter.
  for (let i = at; i < at + len; i++) {
    if (VOWELS.test(word[i]) && (i > at || len <= 2)) return word.slice(0, i) + "*" + word.slice(i + 1);
  }
  return word.slice(0, at + 1) + "*" + word.slice(at + 2);
}

/** The text with every swear word starred. */
export function hideSwearing(text) {
  return String(text).replace(/[\p{L}'ʻ’]+/gu, (word) => {
    const lower = word.toLowerCase();
    for (const [whole, part] of SWEAR) {
      if (!whole.test(lower)) continue;
      const m = part.exec(lower);
      return m ? star(word, m.index, m[0].length) : word;
    }
    return word;
  });
}
