// A small button on FACEIT match pages. It reads only the page address, and changes nothing else on the page.
(() => {
  const ROOM = /\/(cs2|csgo)\/room\/[\w-]+/;
  const LOGO = '<svg viewBox="0 0 28 28" width="20" height="20" aria-hidden="true"><path d="M14 2l11 6.5v11L14 26 3 19.5v-11z" fill="#0D0D0D"/><path d="M11 8.8l8.2 5.2-8.2 5.2z" fill="#FF5A00"/></svg>';
  let host = null, t = CSHL_TEXTS.en, open = false;

  function draw(waiting) {
    const root = host.shadowRoot;
    root.querySelector(".box").innerHTML = "";
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const box = root.querySelector(".box");
    if (open) {
      const panel = el("div", "panel");
      panel.append(el("b", "", t.title));
      const list = el("ol");
      for (const s of [t.s1, t.s2, t.s3]) list.append(el("li", "", s));
      panel.append(list);
      if (waiting) {
        const row = el("div", "row");
        row.append(el("span", "dot"), el("span", "", t.waiting));
        const stop = el("button", "stop", t.cancel);
        stop.onclick = () => { open = false; chrome.runtime.sendMessage({ type: "cancel" }); };
        row.append(stop);
        panel.append(row);
      }
      box.append(panel);
    }
    const main = el("button", "main");
    main.innerHTML = LOGO;
    main.append(el("span", "", t.button));
    main.setAttribute("aria-expanded", String(open));
    main.onclick = () => {
      open = !open;
      if (open) chrome.runtime.sendMessage({ type: "wait" });
      refresh();
    };
    box.append(main);
  }

  async function refresh() {
    if (!host) return;
    const { waitingUntil = 0, lang } = await chrome.storage.local.get(["waitingUntil", "lang"]);
    if (!host) return;
    t = CSHL_TEXTS[cshlLang(lang)];
    draw(Date.now() < waitingUntil);
  }

  function place() {
    const here = ROOM.test(location.pathname);
    if (here && !host) {
      host = document.createElement("div");
      host.id = "cshighlite-helper";
      host.attachShadow({ mode: "open" }).innerHTML = `<style>
        .box { position: fixed; right: 20px; bottom: 20px; z-index: 2147483000; display: flex; flex-direction: column; align-items: flex-end; gap: 10px; font: 14px/1.45 system-ui, sans-serif; color: #f2f2f3; }
        button { font: inherit; cursor: pointer; border: 0; }
        .main { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 18px 0 13px; border-radius: 22px; background: #FF5A00; color: #0D0D0D; font-weight: 700; box-shadow: 0 6px 20px rgb(0 0 0 / .45); }
        .main:hover { background: #ff7a30; }
        button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
        .panel { width: 290px; box-sizing: border-box; padding: 16px; border-radius: 14px; background: #141416; border: 1px solid #2a2a30; box-shadow: 0 10px 30px rgb(0 0 0 / .5); }
        .panel b { font-size: 15px; } ol { margin: 10px 0 0; padding-left: 20px; } li { margin: 6px 0; } li::marker { color: #FF5A00; font-weight: 700; }
        .row { display: flex; align-items: center; gap: 8px; margin-top: 12px; color: #a6a6ae; } .stop { margin-left: auto; background: none; color: #f2f2f3; text-decoration: underline; }
        .dot { width: 8px; height: 8px; border-radius: 50%; background: #FF5A00; animation: p 1.2s infinite alternate; } @keyframes p { to { opacity: .25; } }
        @media (prefers-reduced-motion: reduce) { .dot { animation: none; } }
      </style><div class="box"></div>`;
      document.documentElement.append(host);
      refresh();
    } else if (!here && host) {
      host.remove();
      host = null;
      open = false;
    }
  }

  chrome.storage.onChanged.addListener((c) => {
    if (c.waitingUntil && !c.waitingUntil.newValue) open = false; // the demo arrived
    refresh();
  });
  place();
  // FACEIT changes pages without reloading, so look at the address now and then.
  const timer = setInterval(() => (chrome.runtime?.id ? place() : (clearInterval(timer), host?.remove())), 1000);
})();
