const $ = (id) => document.getElementById(id);
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const origins = chrome.runtime.getManifest().host_permissions;

async function draw() {
  const { lang, job } = await chrome.storage.local.get(["lang", "job"]);
  const now = cshlLang(lang), t = CSHL_TEXTS[now];
  document.documentElement.lang = now;
  $("langs").replaceChildren(...["en", "ru", "uz"].map((l) => {
    const b = make("button", "", l.toUpperCase());
    b.setAttribute("aria-pressed", String(l === now));
    b.onclick = async () => { await chrome.storage.local.set({ lang: l }); draw(); };
    return b;
  }));
  const main = [];
  // Safari asks the player to allow every site; without that the button works only by hand.
  if (await chrome.permissions.contains({ origins }).catch(() => true)) main.push(make("p", "", t.none));
  else {
    const allow = make("button", "go", t.allow);
    allow.onclick = () => chrome.permissions.request({ origins }).then(draw, draw);
    main.push(make("p", "", t.why), allow);
  }
  if (job?.why && ["failed", "manual"].includes(job.phase)) main.push(make("p", "", `${t.problem}: ${job.why}`));
  const site = make("button", "plain", t.site);
  site.onclick = () => chrome.tabs.create({ url: "https://cshighlite.uz/matches" });
  main.push(site);
  $("main").replaceChildren(...main);
  $("note").textContent = `${t.note} · ${chrome.runtime.getManifest().version}`;
}
draw();
