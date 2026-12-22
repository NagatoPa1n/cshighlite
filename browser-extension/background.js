// One press of the button = one demo. The page's own demo button starts the download; this takes over that download
// and passes the file to CSHighlite. If it can't, the download simply goes on and the player drops the file by hand.
const SITE = "https://cshighlite.uz";
const DEMO = /\.dem(\.(zst|gz))?$/i;
const WAIT_MS = 10 * 60 * 1000;
const STALE_MS = 3 * 60 * 1000; // a job that said nothing for this long is dead

const getJob = async () => (await chrome.storage.local.get("job")).job ?? null;
/** job: { match, phase: start|press|signin|get|put|done|failed|manual, percent, at, matchId } */
async function setJob(changes) {
  const job = { ...(await getJob()), ...changes, at: Date.now() };
  await chrome.storage.local.set({ job });
}
const running = (job) => job && ["get", "put"].includes(job.phase) && Date.now() - job.at < STALE_MS;
const badge = (text) => {
  chrome.action.setBadgeBackgroundColor({ color: "#FF5A00" });
  chrome.action.setBadgeText({ text });
};

async function begin(match) {
  if (running(await getJob())) return { ok: false, busy: true };
  await chrome.storage.local.set({ job: { match, phase: "start", percent: 0, at: Date.now() } });
  const me = await fetch(`${SITE}/api/me`, { credentials: "include" }).catch(() => null);
  if (!me?.ok) {
    await setJob({ phase: me?.status === 401 ? "signin" : "failed" });
    if (me?.status === 401) await chrome.tabs.create({ url: `${SITE}/signin` });
    return { ok: false };
  }
  await setJob({ phase: "press" });
  return { ok: true };
}

const waiting = (job) => job?.phase === "press" && Date.now() - job.at < WAIT_MS;
const nameIn = (url) => { try { return decodeURIComponent(new URL(url).pathname.split("/").pop()); } catch { return ""; } };

chrome.downloads.onCreated.addListener(async (item) => {
  const url = item.finalUrl || item.url;
  const name = nameIn(url);
  if (!DEMO.test(name) || !waiting(await getJob())) return;
  const allowed = await chrome.permissions.contains({ origins: [`${new URL(url).origin}/*`] }).catch(() => false);
  if (!allowed) return; // unknown file server: falls back to dropping the file by hand when it is complete
  await setJob({ phase: "get", percent: 0 });
  await chrome.storage.local.set({ taking: item.id });
  await chrome.downloads.pause(item.id).catch(() => {});
  if (!(await chrome.offscreen.hasDocument())) {
    await chrome.offscreen.createDocument({ url: "worker.html", reasons: ["BLOBS"], justification: "Holds the demo while it is sent to CSHighlite." });
  }
  chrome.runtime.sendMessage({ to: "worker", url, name });
});

/** Messages from worker.html while it works. */
async function fromWorker(m) {
  const { taking } = await chrome.storage.local.get("taking");
  if (m.event === "got" && taking) { // the worker has the file coming, so the browser needn't save it too
    await chrome.downloads.cancel(taking).catch(() => {});
    await chrome.downloads.erase({ id: taking }).catch(() => {});
    await chrome.storage.local.set({ taking: 0 });
  }
  if (m.event === "progress") await setJob({ phase: m.phase, percent: m.percent });
  if (m.event === "done") { await setJob({ phase: "done", percent: 100, matchId: m.matchId }); await chrome.offscreen.closeDocument().catch(() => {}); }
  if (m.event === "failed") {
    if (taking) { // could not read it: let the browser finish the download instead
      await setJob({ phase: "press" });
      await chrome.downloads.resume(taking).catch(() => setJob({ phase: "failed" }));
      await chrome.storage.local.set({ taking: 0 });
    } else await setJob({ phase: m.status === 401 ? "signin" : "failed" });
    await chrome.offscreen.closeDocument().catch(() => {});
  }
}

/** By hand: opens the upload page, then the folder with the file selected, so it can be dragged across. */
async function byHand(downloadId) {
  badge("");
  await chrome.tabs.create({ url: `${SITE}/matches#upload` });
  chrome.downloads.show(downloadId);
}

chrome.downloads.onChanged.addListener(async (change) => {
  if (change.state?.current !== "complete") return;
  const [file] = await chrome.downloads.search({ id: change.id });
  if (!file || !DEMO.test(file.filename)) return;
  await chrome.storage.local.set({ lastDemo: { id: file.id, name: file.filename.split(/[\\/]/).pop(), size: file.fileSize } });
  if (waiting(await getJob())) { await setJob({ phase: "manual" }); await byHand(file.id); }
  else badge("1");
});

// Messages are handled one after another, so quick progress reports can't overwrite each other.
let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((m, _sender, reply) => {
  if (m.to === "worker") return;
  if (m.from === "worker") { queue = queue.then(() => fromWorker(m)).catch(console.error); return; }
  (async () => {
    if (m.type === "begin") return reply(await begin(m.match));
    if (m.type === "byHand") {
      const [file] = await chrome.downloads.search({ id: m.id });
      if (!file?.exists) return reply({ ok: false });
      await byHand(file.id);
    }
    reply({ ok: true });
  })();
  return true; // the answer comes later
});
