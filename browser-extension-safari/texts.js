// Safari version: words of the button and the popup. Uzbek and Russian by the browser's language, else English; the popup can change it.
const CSHL_TEXTS = {
  uz: {
    upload: "CSHighlite'ga yuklash", start: "Boshlanmoqda…", get: "Demo olinmoqda", put: "Yuklanmoqda", done: "Tayyor · ochish",
    signin: "Avval CSHighlite'ga kiring", failed: "Xato · qayta urinish",
    press: "FACEITdagi demo yuklab olish tugmasini bosing", busy: "Boshqa demo yuklanmoqda",
    manual: "Demo faylini tanlang",
    none: "FACEIT o'yin sahifasini oching va «CSHighlite'ga yuklash» tugmasini bosing.",
    site: "CSHighlite'ni ochish",
    first: "Avval kengaytma belgisidan saytlarga ruxsat bering", problem: "Oxirgi xato",
    allow: "Saytlarga ruxsat berish", why: "Bir bosishda yuklash uchun Safari'da FACEIT, demo serveri va CSHighlite'ga ruxsat bering.",
    note: "FACEIT mahsuloti emas. Tugmani bosganingizda faqat shu o'yinning demosi CSHighlite'ga yuboriladi; Safari uni Yuklanmalar papkasiga ham saqlaydi. Parolingiz ko'rinmaydi.",
  },
  ru: {
    upload: "Загрузить в CSHighlite", start: "Начинаем…", get: "Получаем демо", put: "Загружаем", done: "Готово · открыть",
    signin: "Сначала войди в CSHighlite", failed: "Ошибка · ещё раз",
    press: "Нажми кнопку скачивания демо на FACEIT", busy: "Загружается другое демо",
    manual: "Выбери файл демо",
    none: "Открой страницу матча на FACEIT и нажми «Загрузить в CSHighlite».",
    site: "Открыть CSHighlite",
    first: "Сначала разреши сайты в значке расширения", problem: "Последняя ошибка",
    allow: "Разрешить доступ к сайтам", why: "Чтобы загружать одним нажатием, разреши в Safari доступ к FACEIT, серверу демо и CSHighlite.",
    note: "Это не продукт FACEIT. По нажатию кнопки в CSHighlite отправляется только демо этого матча; Safari также сохраняет его в «Загрузки». Пароль не виден.",
  },
  en: {
    upload: "Upload to CSHighlite", start: "Starting…", get: "Getting the demo", put: "Uploading", done: "Done · open",
    signin: "Sign in to CSHighlite first", failed: "Failed · try again",
    press: "Now press FACEIT's demo button", busy: "Another demo is uploading",
    manual: "Choose the demo file",
    none: "Open a match page on FACEIT and press “Upload to CSHighlite”.",
    site: "Open CSHighlite",
    first: "First allow the sites: press the extension's icon", problem: "Last problem",
    allow: "Allow the sites", why: "To upload with one press, allow FACEIT, its demo server and CSHighlite in Safari.",
    note: "Not a FACEIT product. Pressing the button sends only that match's demo to CSHighlite; Safari also saves it in Downloads. It cannot see your password.",
  },
};
const cshlLang = (saved) => (CSHL_TEXTS[saved] ? saved : CSHL_TEXTS[navigator.language.slice(0, 2)] ? navigator.language.slice(0, 2) : "en");
