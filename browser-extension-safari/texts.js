// Safari version: words of the button and the popup. Uzbek and Russian by the browser's language, else English; the popup can change it.
const CSHL_TEXTS = {
  uz: {
    upload: "CSHighlite'ga yuklash",
    press: "FACEITdagi demo yuklab olish tugmasini bosing",
    none: "FACEIT o'yin sahifasini oching va «CSHighlite'ga yuklash» tugmasini bosing.",
    site: "CSHighlite'ni ochish",
    choose: "2 · Demo faylini tanlang",
    note: "FACEIT mahsuloti emas. Demo qurilmangizga saqlanadi, uni CSHighlite'da o'zingiz tanlaysiz. Parolingiz ko'rinmaydi.",
  },
  ru: {
    upload: "Загрузить в CSHighlite",
    press: "Нажми кнопку скачивания демо на FACEIT",
    none: "Открой страницу матча на FACEIT и нажми «Загрузить в CSHighlite».",
    site: "Открыть CSHighlite",
    choose: "2 · Выбери файл демо",
    note: "Это не продукт FACEIT. Демо сохраняется на твоём устройстве, и ты сам выбираешь его в CSHighlite. Пароль не виден.",
  },
  en: {
    upload: "Upload to CSHighlite",
    press: "Now press FACEIT's demo button",
    none: "Open a match page on FACEIT and press “Upload to CSHighlite”.",
    site: "Open CSHighlite",
    choose: "2 · Choose the demo file",
    note: "Not a FACEIT product. The demo is saved on your device and you choose it on CSHighlite yourself. It cannot see your password.",
  },
};
const cshlLang = (saved) => (CSHL_TEXTS[saved] ? saved : CSHL_TEXTS[navigator.language.slice(0, 2)] ? navigator.language.slice(0, 2) : "en");
