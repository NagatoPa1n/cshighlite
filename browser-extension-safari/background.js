// Safari version. One press of the button = one demo. Safari gives extensions no downloads API, so this watches for the address
// the page's own demo button opens (webNavigation, or page.js inside the page), reads that same demo, and hands it to a CSHighlite tab (carry.js), which uploads it as the
// signed-in player. Safari itself also saves the file, so if anything here fails the player can still choose it by hand.
const SITE = "https://cshighlite.uz";
const DEMO = /\.dem(\.(zst|gz))?$/i;
const WAIT_MS = 10 * 60 * 1000;
const STALE_MS = 3 * 60 * 1000; // a job that said nothing for this long is dead
const PIECE = 1536 * 1024; // bytes per message to the tab; a multiple of 3, so the base64 needs no padding

const getJob = async () => (await chrome.storage.local.get("job")).job ?? null;
/** job: { match, phase: allow|press|signin|get|put|done|failed|manual, percent, at, matchId, tab, url, name, why }
 * why: shown in the popup when it did not work */
async function setJob(changes) {
  const job = { ...(await getJob()), ...changes, at: Date.now() };
  if (!["get", "put"].includes(job.phase)) delete job.url; // the demo's address is kept only while it is needed
  await chrome.storage.local.set({ job });
}
const running = (job) => job && ["get", "put"].includes(job.phase) && Date.now() - job.at < STALE_MS;
const allowed = () => chrome.permissions.contains({ origins: chrome.runtime.getManifest().host_permissions }).catch(() => true);
const waiting = (job) => job?.phase === "press" && Date.now() - job.at < WAIT_MS;
const nameIn = (url) => { try { return decodeURIComponent(new URL(url).pathname.split("/").pop()); } catch { return ""; } };

let taking = false; // the page may open the address twice (new tab, then the file)
const HOSTS = /\.(faceit-cdn\.net|backblazeb2\.com)$/;
async function take(url) {
  const name = nameIn(url);
  if (taking || !DEMO.test(name) || new URL(url).protocol !== "https:" || !HOSTS.test(new URL(url).hostname)) return;
  taking = true;
  try {
    if (!waiting(await getJob())) return;
    await setJob({ phase: "get", percent: 0, url, name, tab: 0 });
    // Phones stop tabs in the background, so there the tab is shown.
    const tab = await chrome.tabs.create({ url: `${SITE}/matches`, active: /iPhone|iPad|Android/.test(navigator.userAgent) });
    await setJob({ tab: tab.id });
  } finally {
    taking = false;
  }
}
chrome.webNavigation?.onBeforeNavigate.addListener(({ url }) => take(url));

function base64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  return btoa(s);
}

/** The CSHighlite tab is ready: read the demo and pass it on piece by piece, waiting for each to arrive. */
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "carry") return;
  let open = true, over = false, arrived = null;
  let queue = Promise.resolve();
  const say = (changes) => (queue = queue.then(() => setJob(changes)));
  const end = async (changes) => { if (over) return; over = true; await say(changes); };
  port.onDisconnect.addListener(() => { open = false; arrived?.(); end({ phase: "failed", why: "tab closed" }); });
  port.onMessage.addListener(async (m) => {
    if (m.got) arrived?.();
    if (m.put !== undefined && !over) say({ phase: "put", percent: m.put });
    if (m.signin) { await end({ phase: "signin" }); chrome.tabs.update(port.sender.tab.id, { active: true }).catch(() => {}); port.disconnect(); }
    if (m.failed) { await end({ phase: "failed", why: m.failed }); chrome.tabs.remove(port.sender.tab.id).catch(() => {}); }
    if (m.done) { await end({ phase: "done", percent: 100, matchId: m.done }); chrome.tabs.remove(port.sender.tab.id).catch(() => {}); }
    if (m.ready) read().catch(async (e) => { await end({ phase: "manual", why: e.message }); chrome.tabs.remove(port.sender.tab.id).catch(() => {}); });
  });
  const pass = (message) => new Promise((ok, no) => { if (!open) return no(new Error("closed")); arrived = ok; port.postMessage(message); });

  async function read() {
    const job = await getJob();
    if (!job?.url) throw new Error("no address");
    const res = await fetch(job.url, { credentials: "omit" });
    if (!res.ok) throw new Error(`file server: ${res.status}`);
    const total = Number(res.headers.get("content-length")) || 0;
    const piece = new Uint8Array(PIECE);
    let filled = 0, size = 0, shown = 0;
    for (const reader = res.body.getReader(); ;) {
      const { done, value } = await reader.read();
      for (let i = 0; value && i < value.length;) {
        const n = Math.min(PIECE - filled, value.length - i);
        piece.set(value.subarray(i, i + n), filled);
        filled += n; i += n; size += n;
        if (filled === PIECE) { await pass({ piece: base64(piece) }); filled = 0; }
      }
      if (done) break;
      if (Date.now() - shown > 250) { shown = Date.now(); say({ phase: "get", percent: total ? Math.floor((size * 100) / total) : 0 }); }
      if (!open) { reader.cancel(); throw new Error("closed"); }
    }
    if (total && size !== total && !res.headers.get("content-encoding")) throw new Error("cut off");
    if (filled) await pass({ piece: base64(piece.subarray(0, filled)) });
    port.postMessage({ end: job.name });
  }
});

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  (async () => {
    const job = await getJob();
    if (m.type === "begin") {
      if (running(job)) return reply({ busy: true });
      const ok = await allowed();
      await chrome.storage.local.set({ job: { match: m.match, phase: ok ? "press" : "allow", percent: 0, at: Date.now() } });
      return reply({ ok });
    }
    if (m.type === "demo" && job?.match === m.match) await take(m.url);
    // The page's button was pressed, but no demo address was seen: go on by hand.
    if (m.type === "nothing" && job?.match === m.match && job.phase === "press") await setJob({ phase: "manual", why: "demo address not seen" });
    // A CSHighlite tab asks whether it was opened for a demo. It can ask before its number is saved.
    if (m.type === "forMe") {
      for (let i = 0, j = job; i < 20 && j?.phase === "get"; i++, j = await getJob()) {
        if (j.tab) return reply({ yes: j.tab === sender.tab?.id && Boolean(j.url) });
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    reply({});
  })();
  return true; // the answer comes later
});
