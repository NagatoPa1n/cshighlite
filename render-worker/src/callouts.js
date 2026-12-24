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
  { say: "ТЕМПЛ", heard: ["темпл", "темпел", "temple"] },
  { say: "ПЛАНТ", heard: ["плант", "плэнт", "plant"] },
];

// Callouts of one map only, so a word that is ordinary on other maps ("яма", "банан") is left alone there.
// "keep: true" keeps the word's Russian ending and only writes it in capitals: "на банане" -> "на БАНАНЕ".
export const MAP_CALLOUTS = {
  mirage: [
    { say: "АПС", heard: ["апс", "апсы", "апсах"] },
    { say: "ЛАДДЕР", heard: ["ладдер", "лестница", "лестнице", "ladder"] },
    { say: "ФАЕРБОКС", heard: ["фаербокс", "файербокс", "firebox"] },
    { say: "ТИКЕТ", heard: ["тикет", "тикетах", "ticket", "booth"] },
    { say: "БЕНЧ", heard: ["бенч", "бенчи", "bench"] },
    { say: "ДЖАНГЛ", heard: ["джангл", "джунгли", "джангел", "jungle"] },
    { say: "ТЕТРИС", heard: ["тетрис", "tetris"] },
    { say: "СЭНДВИЧ", heard: ["сэндвич", "сендвич", "сэндвичь", "sandwich"] },
    { say: "АПАРТЫ", heard: ["апарты", "апартаменты", "апарт", "апартах"] },
    { say: "МАРКЕТ", heard: ["маркет", "market"], keep: true },
    { say: "ТИ РАМП", heard: ["ти рамп", "т рамп", "тирамп", "t ramp"] },
    { say: "ОКНО", heard: ["окно", "окне", "окна"], keep: true },
    { say: "КУХНЯ", heard: ["кухня", "кухне", "кухню"], keep: true },
    { say: "ТОП МИД", heard: ["топ мид", "топмид", "top mid"] },
  ],
  inferno: [
    { say: "БОКСЫ", heard: ["боксы", "боксах", "бокс", "boxes"] },
    { say: "ПЕРВАЯ ОРАНЖЕВАЯ", heard: ["первая оранжевая", "первой оранжевой"] },
    { say: "ВТОРАЯ ОРАНЖЕВАЯ", heard: ["вторая оранжевая", "второй оранжевой"] },
    { say: "КОНСТРАКШН", heard: ["констракшн", "конструкшн", "construction"] },
    { say: "БАНАН", heard: ["банан"], keep: true },
    { say: "АРКА", heard: ["арка", "арке", "арку", "арки"], keep: true },
    { say: "ГРОБ", heard: ["гроб", "гробу", "гробе"], keep: true },
    { say: "ЯМА", heard: ["яма", "яме", "яму", "ямы"], keep: true },
    { say: "БАЛКОН", heard: ["балкон"], keep: true },
    { say: "ЛИБА", heard: ["либа", "либе", "либу", "библиотека", "библиотеке", "library"] },
    { say: "АПЫ", heard: ["апы", "апс", "апсы", "апах", "апартаменты", "апарты"] },
    { say: "КАР", heard: ["кар", "car"] },
    { say: "ТРИ ТАЧКИ", heard: ["три тачки", "три машины"] },
  ],
  dust2: [
    { say: "КАРМАН", heard: ["карман"], keep: true },
    { say: "ГЕЙТ", heard: ["гейт", "гейты", "gate"] },
    { say: "ДВЕРИ", heard: ["двери", "дверях", "дверь"], keep: true },
    { say: "ЛОНГ", heard: ["лонг", "long"], keep: true },
    { say: "ЯМА", heard: ["яма", "яме", "яму", "ямы"], keep: true },
    { say: "КЭТ", heard: ["кэт", "кет", "кат", "cat", "катвок", "кэтвок"] },
    { say: "ТУННЕЛИ", heard: ["туннел", "тунел"], keep: true },
    { say: "АППЕР", heard: ["аппер", "апер", "upper"] },
    { say: "ЛОУЭР", heard: ["лоуэр", "ловер", "лоер", "lower"] },
    { say: "ГУСЬ", heard: ["гусь", "гуся", "гусе", "goose"] },
    { say: "ИКСБОКС", heard: ["иксбокс", "икс бокс", "xbox", "x box"] },
    { say: "СИНИЕ", heard: ["синие", "синих", "синим"], keep: true },
  ],
  nuke: [
    { say: "ГАРАЖ", heard: ["гараж"], keep: true },
    { say: "МИНИ", heard: ["мини", "mini"] },
    { say: "ДЕКОН", heard: ["декон", "decon"] },
    { say: "ХАТ", heard: ["хат", "хатка", "хатке", "хатку", "hut"] },
    { say: "СЕКРЕТ", heard: ["секрет", "secret"], keep: true },
    { say: "АУТСАЙД", heard: ["аутсайд", "outside"], keep: true },
    { say: "СИЛОСЫ", heard: ["силос", "силосы", "силосах", "silo"] },
    { say: "ЛОББИ", heard: ["лобби", "lobby"] },
    { say: "ВЕНТЫ", heard: ["венты", "вент", "вентах", "вентиляция", "вентиляции", "vent", "vents"] },
    { say: "РАМПА", heard: ["рампа", "рампе", "рампу", "рампы"], keep: true },
    { say: "ТРАКИ", heard: ["траки", "трак", "траках", "фуры", "фура"] },
  ],
  ancient: [
    { say: "РЕД РУМ", heard: ["ред рум", "редрум", "red room"] },
    { say: "ЛАВА", heard: ["лава", "лаве", "lava"] },
    { say: "ДОНАТ", heard: ["донат", "donut"], keep: true },
    { say: "ТЕМПЛ", heard: ["темпл", "temple"], keep: true },
    { say: "ЭЛБОУ", heard: ["элбоу", "эльбоу", "elbow"] },
    { say: "КЕЙВ", heard: ["кейв", "кэйв", "cave"] },
    { say: "ХАУС", heard: ["хаус", "house"] },
  ],
  overpass: [
    { say: "МОНСТР", heard: ["монстр", "monster"], keep: true },
    { say: "ФОНТАН", heard: ["фонтан", "fountain"], keep: true },
    { say: "ТУАЛЕТЫ", heard: ["туалет"], keep: true },
    { say: "ПАРК", heard: ["парк", "park"], keep: true },
    { say: "ХИВЕН", heard: ["хивен", "хэвен", "хевен", "heaven"] },
    { say: "БАНК", heard: ["банк", "bank"], keep: true },
    { say: "ПИЦЦА", heard: ["пицца", "пиццу", "пицце"], keep: true },
  ],
  train: [
    { say: "АЙВИ", heard: ["айви", "ivy"] },
    { say: "ПОПДОГ", heard: ["попдог", "поп дог", "popdog"] },
    { say: "ХЭВЕН", heard: ["хэвен", "хевен", "heaven"] },
    { say: "ВАГОНЫ", heard: ["вагон"], keep: true },
  ],
  vertigo: [
    { say: "РАМПА", heard: ["рампа", "рампе", "рампу", "рампы"], keep: true },
    { say: "ЛИФТ", heard: ["лифт"], keep: true },
    { say: "ЛЕСА", heard: ["леса", "лесах", "стройка", "стройке", "scaffolding"] },
  ],
};

// Said on every map.
export const COMMON_CALLOUTS = [
  { say: "SMOKES ON A", heard: ["смоки на а", "смоки на эй", "смок на а", "смоки а", "смоки на a", "smokes on a", "smoke on a"] },
  { say: "SMOKES ON B", heard: ["смоки на б", "смоки на би", "смоки на бэ", "смок на б", "смоки би", "смоки на b", "smokes on b", "smoke on b"] },
  { say: "FAST A", heard: ["фаст а", "фаст эй", "фаст a", "фастом на а", "fast a"] },
  { say: "FAST B", heard: ["фаст б", "фаст би", "фаст бэ", "фаст b", "фастом на б", "fast b"] },
  { say: "МИД", heard: ["мид", "mid"], keep: true },
  // Calls about the round, the buy and utility
  { say: "ФУЛЛ БАЙ", heard: ["фулл бай", "фул бай", "фулбай", "full buy"] },
  { say: "ЭКО", heard: ["эко", "eco"] },
  { say: "ФОРС", heard: ["форс", "форсим", "форсбай", "форс бай", "force"] },
  { say: "СЕЙВ", heard: ["сейв", "сэйв"], keep: true },
  { say: "РОТЕЙТ", heard: ["ротейт", "ротэйт", "ротейн"], keep: true },
  { say: "ЛОУ", heard: ["лоу", "лов хп", "low"] },
  { say: "ДЕФЬЮЗ", heard: ["дефьюз", "дефуз", "дефайз", "дифьюз", "дефюз", "defuse"] },
  { say: "СМОК", heard: ["смок", "смоук"], keep: true },
  { say: "ФЛЕШ", heard: ["флеш", "флэш", "флешк", "флэшк"], keep: true },
  { say: "МОЛИК", heard: ["молик", "молотов", "моли"], keep: true },
  { say: "AWP", heard: ["авп", "эвп", "awp", "авпшер", "авпшник"] },
  { say: "ДИГЛ", heard: ["дигл", "deagle"], keep: true },
  { say: "КЛАТЧ", heard: ["клатч", "клач"], keep: true },
  { say: "ЭЙС", heard: ["эйс", "ace"] },
  { say: "ТРЕЙД", heard: ["трейд", "трэйд"], keep: true },
  { say: "ДРОП", heard: ["дроп"], keep: true },
  { say: "ПУШ", heard: ["пуш"], keep: true },
  // "Бейк" is how players say and Whisper writes "fake" (a fake push).
  { say: "ФЕЙК", heard: ["фейк", "фэйк", "бейк", "бэйк", "fake"] },
  { say: "БОМБА", heard: ["бомба", "бомбу", "бомбе", "бомбой", "си четыре", "c4"], keep: true },
  { say: "СИ ТИ", heard: ["си ти", "сити", "кт спавн", "ct spawn"] },
  // КТ is a place (the CT side of the map, around CT spawn): "2 кт" = two enemies at CT.
  { say: "КТ", heard: ["кт", "ка тэ", "ка те", "кэтэ", "кати"] },
];

// Callouts run together with the next word: Whisper writes a different, real word. Only fixed where
// that word can't be meant ("коня вышел" isn't Russian; "КОН, вышел" = "someone came out of connector").
// [pattern, replacement]: $1, $2... are the pattern's groups.
export const PHRASES = [
  [/(?<![\p{L}\p{N}])кон[яи]?[\s,]+(выш(?:ел|ла|ли|ло))(?![\p{L}\p{N}])/giu, "КОН, $1"],
];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// One pattern per callout; spaces and dashes inside may vary ("а сайд", "а  сайд", "а-сайд").
// "keep" callouts also match the word's ending ("банан|е") and are written in capitals as heard.
function compile(list) {
  return list.map(({ say, heard, keep }) => ({
    say,
    keep: !!keep,
    re: new RegExp(
      `(?<![\\p{L}\\p{N}])(?:${heard.map((h) => escapeRe(h).replace(/[ -]/g, "[\\s-]*")).join("|")})${keep ? "\\p{L}{0,4}" : ""}(?![\\p{L}\\p{N}])`,
      "giu",
    ),
  }));
}

const PATTERNS = compile([...COMMON_CALLOUTS, ...CALLOUTS]);
const MAP_PATTERNS = Object.fromEntries(Object.entries(MAP_CALLOUTS).map(([m, list]) => [m, compile(list)]));

// What Whisper is told to expect: calls the way players say them. Whole short calls work much better than a list of
// words (with a list it still wrote "Коннето" for "Кон нету").
const HINTS = {
  ru: "Один кон. Мид нету. Двое Б апс. Кар, молли. Он лоу. Дай флеш. Найс шот. Рамп чисто. Ещё один мид. Кт смок. Connector, one mid. Го пуш.",
  en: "One connector. Nobody mid. Two B apps. Car, molly. He's low. Flash me. Nice shot. Ramp clear. One more mid. CT smoke. Go push.",
};
/** The hint for Whisper: this map's own places, then the calls (the end of the hint counts most). */
export function hints(map, lang) {
  const own = (MAP_CALLOUTS[mapKey(map)] ?? [])
    .map(({ heard }) => heard.find((h) => (lang === "ru" ? /^[а-яё ]+$/i : /^[a-z ]+$/i).test(h)))
    .filter(Boolean);
  return `${own.length ? `Counter-Strike 2: ${own.join(", ")}. ` : ""}${HINTS[lang]}`;
}

// Calls Whisper keeps mishearing the same way, corrected by players who were there: [pattern, what was said].
// Only sounds that make no sense in the game, so normal sentences are not touched.
const W = "(?<![\\p{L}\\p{N}])";
const E = "(?![\\p{L}\\p{N}])";
const MISHEARD = [
  [new RegExp(`${W}(more|one|two|top|last)[ ,]+(?:meat|meet|meets|mead)${E}`, "giu"), "$1 mid"],
  [new RegExp(`${W}(?:конь|коня|кони|кон)[ ,]*(?:нету|нето|это|ето)${E}|${W}кон+ет[оу]${E}`, "giu"), "Кон нету"],
  [new RegExp(`${W}(?:[эеа]дин|один|engine|enjin|edin|adin|odin)[ ,]+(?:бафс|бапс|бабс|баффс|buffs|babs|baps)${E}`, "giu"), "Один Б апс"],
  [new RegExp(`${W}[эао]дин-?ба[пфб]?с+${E}`, "giu"), "Один Б апс"],
  [new RegExp(`${W}(?:бафс|бапс|бабс)${E}`, "giu"), "Б апс"],
  [new RegExp(`${W}кармол[иыл]${E}`, "giu"), "Кар, молли"],
];
export function fixMisheard(text) {
  return MISHEARD.reduce((t, [re, to]) => t.replace(re, to), text);
}

/** Names of the places on a map, for Claude. */
export function placeNames(map) {
  return [...(MAP_CALLOUTS[mapKey(map)] ?? []), ...CALLOUTS].map(({ say, heard }) => `${say} (${heard.slice(0, 3).join(", ")})`);
}

/** "de_mirage" / "Mirage" -> "mirage" */
const mapKey = (map) => String(map ?? "").toLowerCase().replace(/^(de|cs|ar)_/, "").replace(/[^a-z0-9]/g, "");

/** The line with its callouts written the usual way; the map's own callouts too when the map is known. */
export function fixCallouts(text, map) {
  let out = text;
  for (const [re, to] of PHRASES) out = out.replace(re, to);
  const own = MAP_PATTERNS[mapKey(map)] ?? [];
  for (const { say, re, keep } of [...own, ...PATTERNS]) {
    out = out.replace(re, (m) => (keep ? m.toUpperCase() : say));
  }
  return out;
}
