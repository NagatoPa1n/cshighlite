// Words of the button and the popup. Uzbek and Russian by the browser's language, else English; the popup can change it.
const CSHL_TEXTS = {
  uz: {
    upload: "CSHighlite'ga yuklash", start: "Boshlanmoqda…", get: "Demo olinmoqda", put: "Yuklanmoqda", done: "Tayyor · ochish",
    signin: "Avval CSHighlite'ga kiring", failed: "Xato · qayta urinish",
    press: "FACEITdagi demo yuklab olish tugmasini bosing", busy: "Boshqa demo yuklanmoqda",
    manual: "Faylni CSHighlite'ga tashlang",
    none: "FACEIT o'yin sahifasini oching va «CSHighlite'ga yuklash» tugmasini bosing.",
    last: "Oxirgi demo", send: "Faylni qo'lda yuklash", site: "CSHighlite'ni ochish", gone: "Bu fayl endi kompyuterda yo'q.",
    note: "FACEIT mahsuloti emas. Tugmani bosganingizda faqat shu o'yinning demosi CSHighlite'ga yuboriladi. Parolingiz ko'rinmaydi.",
  },
  ru: {
    upload: "Загрузить в CSHighlite", start: "Начинаем…", get: "Получаем демо", put: "Загружаем", done: "Готово · открыть",
    signin: "Сначала войди в CSHighlite", failed: "Ошибка · ещё раз",
    press: "Нажми кнопку скачивания демо на FACEIT", busy: "Загружается другое демо",
    manual: "Перетащи файл в CSHighlite",
    none: "Открой страницу матча на FACEIT и нажми «Загрузить в CSHighlite».",
    last: "Последнее демо", send: "Загрузить файл вручную", site: "Открыть CSHighlite", gone: "Этого файла больше нет на компьютере.",
    note: "Это не продукт FACEIT. По нажатию кнопки в CSHighlite отправляется только демо этого матча. Пароль не виден.",
  },
  en: {
    upload: "Upload to CSHighlite", start: "Starting…", get: "Getting the demo", put: "Uploading", done: "Done · open",
    signin: "Sign in to CSHighlite first", failed: "Failed · try again",
    press: "Now press FACEIT's demo button", busy: "Another demo is uploading",
    manual: "Drop the file on CSHighlite",
    none: "Open a match page on FACEIT and press “Upload to CSHighlite”.",
    last: "Last demo", send: "Upload the file by hand", site: "Open CSHighlite", gone: "This file is no longer on your computer.",
    note: "Not a FACEIT product. Pressing the button sends only that match's demo to CSHighlite. It cannot see your password.",
  },
};
const cshlLang = (saved) => (CSHL_TEXTS[saved] ? saved : CSHL_TEXTS[navigator.language.slice(0, 2)] ? navigator.language.slice(0, 2) : "en");
