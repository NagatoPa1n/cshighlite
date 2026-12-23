// Safari version. Adds one button to FACEIT match pages, under FACEIT's own demo button.
// Safari gives extensions no access to downloads, so it takes two presses: the first presses FACEIT's button for the player
// (Safari saves the demo), the second opens CSHighlite, where the player chooses that file.
(() => {
  const ROOM = /\/(?:cs2|csgo)\/room\/([\w-]+)/;
  const LOGO = '<svg viewBox="0 0 28 28" width="20" height="20" aria-hidden="true"><path d="M14 2l11 6.5v11L14 26 3 19.5v-11z" fill="#FF5A00"/><path d="M11 8.8l8.2 5.2-8.2 5.2z" fill="#0D0D0D"/></svg>';
  let host = null;
  const KEEP = 60 * 60 * 1000; // how long the second step is offered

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
    const { step, lang } = await chrome.storage.local.get(["step", "lang"]);
    if (!host) return;
    const t = CSHL_TEXTS[cshlLang(lang)];
    const phase = step && step.match === match() && Date.now() - step.at < KEEP ? step.phase : "idle";
    const button = host.shadowRoot.querySelector("button");
    button.querySelector("span").textContent = { idle: t.upload, press: t.press, choose: t.choose }[phase];
    button.style.setProperty("--p", phase === "choose" ? "50%" : "0%");
    button.onclick = () => (phase === "choose" ? window.open("https://cshighlite.uz/matches#upload", "_blank", "noopener") : press());
  }

  const save = (phase) => chrome.storage.local.set({ step: { match: match(), phase, at: Date.now() } });

  function press() {
    const own = demoButton();
    if (!own) return save("press"); // not on the page: ask the player to press it
    own.click();
    save("choose");
  }

  // The player pressed FACEIT's button after being asked to.
  document.addEventListener("click", async (e) => {
    if (!e.isTrusted || !match() || !demoButton()?.contains(e.target)) return;
    const { step } = await chrome.storage.local.get("step");
    if (step?.phase === "press" && step.match === match()) save("choose");
  }, true);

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

  chrome.storage.onChanged.addListener((c) => { if (c.step || c.lang) draw(); });
  place();
  // FACEIT changes pages without reloading, so look again now and then.
  const timer = setInterval(() => (chrome.runtime?.id ? place() : (clearInterval(timer), host?.remove())), 1000);
})();
