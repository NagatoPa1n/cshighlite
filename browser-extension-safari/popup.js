const $ = (id) => document.getElementById(id);
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

async function draw(missing) {
  const { lang, lastDemo } = await chrome.storage.local.get(["lang", "lastDemo"]);
  const now = cshlLang(lang), t = CSHL_TEXTS[now];
  document.documentElement.lang = now;
  $("langs").replaceChildren(...["en", "ru", "uz"].map((l) => {
    const b = make("button", "", l.toUpperCase());
    b.setAttribute("aria-pressed", String(l === now));
    b.onclick = async () => { await chrome.storage.local.set({ lang: l }); draw(); };
    return b;
  }));
  const main = [];
  if (lastDemo) {
    const file = make("div", "file");
    file.append(make("small", "", t.last), make("span", "", lastDemo.name));
    if (lastDemo.size > 0) file.append(make("small", "", `${Math.round(lastDemo.size / 1048576)} MB`));
    const go = make("button", "go", t.send);
    go.onclick = async () => { if (!(await chrome.runtime.sendMessage({ type: "byHand", id: lastDemo.id })).ok) draw(true); };
    main.push(file, go);
    if (missing) main.push(make("p", "", t.gone));
  } else main.push(make("p", "", t.none));
  const site = make("button", "plain", t.site);
  site.onclick = () => chrome.tabs.create({ url: "https://cshighlite.uz/matches" });
  main.push(site);
  $("main").replaceChildren(...main);
  $("note").textContent = t.note;
}
chrome.action.setBadgeText({ text: "" });
draw();
