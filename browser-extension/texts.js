// Words of the button and the popup. Uzbek and Russian by the browser's language, else English; the popup can change it.
const CSHL_TEXTS = {
  uz: {
    button: "Klip qilish", title: "Demodan klip qiling",
    s1: "FACEITdagi demo yuklab olish tugmasini bosing.",
    s2: "Yuklab bo'lingach, CSHighlite va fayl turgan papka ochiladi.",
    s3: "Faylni CSHighlite sahifasiga tashlang. Tamom!",
    waiting: "Demo kutilmoqda…", cancel: "Bekor qilish",
    none: "Hali demo yuklanmagan. FACEIT o'yin sahifasini oching va demoni yuklab oling.",
    last: "Oxirgi demo", send: "CSHighlite'ga yuklash", site: "CSHighlite'ni ochish", gone: "Bu fayl endi kompyuterda yo'q.",
    note: "FACEIT mahsuloti emas. Kengaytma FACEITdan hech narsa yuklamaydi va parolingizni ko'rmaydi.",
  },
  ru: {
    button: "Сделать клип", title: "Клип из демо",
    s1: "Нажми кнопку скачивания демо на FACEIT.",
    s2: "Когда файл скачается, откроются CSHighlite и папка с файлом.",
    s3: "Перетащи файл на страницу CSHighlite. Готово!",
    waiting: "Ждём демо…", cancel: "Отмена",
    none: "Демо пока нет. Открой страницу матча на FACEIT и скачай демо.",
    last: "Последнее демо", send: "Загрузить в CSHighlite", site: "Открыть CSHighlite", gone: "Этого файла больше нет на компьютере.",
    note: "Это не продукт FACEIT. Расширение ничего не скачивает с FACEIT и не видит твой пароль.",
  },
  en: {
    button: "Make a clip", title: "Turn the demo into a clip",
    s1: "Press FACEIT's own button to download the demo.",
    s2: "When it is downloaded, CSHighlite and the file's folder open.",
    s3: "Drop the file on the CSHighlite page. Done!",
    waiting: "Waiting for the demo…", cancel: "Cancel",
    none: "No demo yet. Open a match page on FACEIT and download its demo.",
    last: "Last demo", send: "Upload to CSHighlite", site: "Open CSHighlite", gone: "This file is no longer on your computer.",
    note: "Not a FACEIT product. The extension downloads nothing from FACEIT and cannot see your password.",
  },
};
const cshlLang = (saved) => (CSHL_TEXTS[saved] ? saved : CSHL_TEXTS[navigator.language.slice(0, 2)] ? navigator.language.slice(0, 2) : "en");
