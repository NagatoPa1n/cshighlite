// Safari version. Adds one button to FACEIT match pages, under FACEIT's own demo button. Pressing it presses that button for the player.
(() => {
  const ROOM = /\/(?:cs2|csgo)\/room\/([\w-]+)/;
  const LOGO = '<svg viewBox="0 0 28 28" width="20" height="20" aria-hidden="true"><path d="M14 2l11 6.5v11L14 26 3 19.5v-11z" fill="#FF5A00"/><path d="M11 8.8l8.2 5.2-8.2 5.2z" fill="#0D0D0D"/></svg>';
  let host = null;
  let note = ""; // short message instead of the state, e.g. "another demo is uploading"

  const match = () => ROOM.exec(location.pathname)?.[1] ?? null;

  /** FACEIT's button by its words, so changes in its code don't matter. Other extensions' buttons name another site. */
  function demoButton() {
    const all = [...document.querySelectorAll("button, a")].filter((b) => {
      const words = b.textContent.trim();
      return words.length < 40 && /\bdemo\b|демо/i.test(words) && !/upload|leetify|загруз/i.test(words) && b.offsetWidth > 0;
    });
    return all.find((b) => /watch|download|смотр|скач/i.test(b.textContent)) ?? all[0] ?? null;
  }

  async function draw() {
    if (!host) return;
    const { job, lang } = await chrome.storage.local.get(["job", "lang"]);
    if (!host) return;
    const t = CSHL_TEXTS[cshlLang(lang)];
    const mine = job && job.match === match() ? job : null;
    let phase = mine?.phase ?? "idle";
    if (["start", "get", "put"].includes(phase) && Date.now() - mine.at > 180000) phase = "failed";
    const button = host.shadowRoot.querySelector("button");
    const words = { idle: t.upload, start: t.start, press: t.press, signin: t.signin, get: `${t.get} ${mine?.percent}%`, put: `${t.put} ${mine?.percent}%`, done: t.done, failed: t.failed, manual: t.manual, allow: t.first }[phase];
    button.querySelector("span").textContent = note || words;
    button.style.setProperty("--p", phase === "get" ? `${mine.percent / 2}%` : phase === "put" ? `${50 + mine.percent / 2}%` : phase === "done" ? "100%" : "0%");
    button.disabled = ["start", "get", "put"].includes(phase);
    button.onclick = () => (phase === "manual" ? window.open("https://cshighlite.uz/matches#upload", "_blank", "noopener") : phase === "done" ? window.open(`https://cshighlite.uz/matches/${mine.matchId}`, "_blank", "noopener") : press());
  }

  async function press() {
    note = "";
    let res = null;
    try { res = await chrome.runtime.sendMessage({ type: "begin", match: match() }); } catch { /* answered below */ }
    if (!res) { // the extension's background part does not answer: go on by hand
      await chrome.storage.local.set({ job: { match: match(), phase: "manual", why: "background not running", at: Date.now() } });
      return demoButton()?.click();
    }
    if (res?.busy) {
      note = CSHL_TEXTS[cshlLang((await chrome.storage.local.get("lang")).lang)].busy;
      draw();
      setTimeout(() => { note = ""; draw(); }, 4000);
    } else if (res?.ok) {
      const own = demoButton(), room = match();
      document.dispatchEvent(new CustomEvent("cshighlite:arm"));
      if (!own) return; // the button now asks the player to press it
      own.click();
      setTimeout(() => chrome.runtime.sendMessage({ type: "nothing", match: room }).catch(() => {}), 25000);
    }
  }

  function build() {
    host = document.createElement("div");
    host.id = "cshighlite-helper";
    host.attachShadow({ mode: "open" }).innerHTML = `<style>
      :host { display: block; width: 100%; margin: 8px 0; }
      :host(.float) { position: fixed; right: 20px; bottom: 20px; width: auto; margin: 0; z-index: 2147483000; }
      button { position: relative; overflow: hidden; display: flex; align-items: center; justify-content: center; gap: 9px; box-sizing: border-box; width: 100%; min-height: 44px; padding: 0 18px;
        border: 1.5px solid #FF5A00; border-radius: 10px; background: #141416; color: #f2f2f3; font: 700 14px/1.2 system-ui, sans-serif; cursor: pointer; }
      button::before { content: ""; position: absolute; inset: 0 auto 0 0; width: var(--p, 0%); background: rgb(255 90 0 / .32); transition: width .3s; }
      svg, span { position: relative; } span { font-variant-numeric: tabular-nums; }
      button:hover:not(:disabled) { background: #26180f; } button:disabled { cursor: default; } button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
      :host(.float) button { box-shadow: 0 6px 20px rgb(0 0 0 / .45); }
    </style><button type="button">${LOGO}<span aria-live="polite"></span></button>`;
  }

  function place() {
    if (!match()) { host?.remove(); host = null; return; }
    const isNew = !host;
    if (isNew) build();
    const own = demoButton();
    if (own) {
      if (own.nextElementSibling !== host) own.after(host);
      host.classList.remove("float");
    } else if (!host.isConnected || !host.classList.contains("float")) {
      document.documentElement.append(host);
      host.classList.add("float");
    }
    if (isNew || room !== match()) { room = match(); draw(); }
  }
  let room = null;

  document.addEventListener("cshighlite:demo", (e) => {
    if (typeof e.detail === "string") chrome.runtime.sendMessage({ type: "demo", match: match(), url: e.detail }).catch(() => {});
  });
  chrome.storage.onChanged.addListener((c) => { if (c.job || c.lang) draw(); });
  place();
  // FACEIT changes pages without reloading, so look again now and then.
  const timer = setInterval(() => (chrome.runtime?.id ? place() : (clearInterval(timer), host?.remove())), 1000);
})();
