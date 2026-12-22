// Watches this browser's own downloads for CS2 demos. It never asks FACEIT for anything.
const SITE = "https://cshighlite.uz/matches#upload";
const DEMO = /\.dem(\.(zst|gz))?$/i;
const WAIT_MS = 30 * 60 * 1000; // after "Make a clip", the next demo opens by itself for this long

const badge = (text) => {
  chrome.action.setBadgeBackgroundColor({ color: "#FF5A00" });
  chrome.action.setBadgeText({ text });
};

/** Opens the upload page, then the folder with the file selected, so it can be dragged across. */
async function send(downloadId) {
  badge("");
  await chrome.tabs.create({ url: SITE });
  chrome.downloads.show(downloadId);
}

chrome.downloads.onChanged.addListener(async (change) => {
  if (change.state?.current !== "complete") return;
  const [file] = await chrome.downloads.search({ id: change.id });
  if (!file || !DEMO.test(file.filename)) return;
  const name = file.filename.split(/[\\/]/).pop();
  const { waitingUntil = 0 } = await chrome.storage.local.get("waitingUntil");
  await chrome.storage.local.set({ lastDemo: { id: file.id, name, size: file.fileSize }, waitingUntil: 0 });
  if (Date.now() < waitingUntil) await send(file.id);
  else badge("1"); // not asked for: only show that a demo is ready
});

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  (async () => {
    if (message.type === "wait") await chrome.storage.local.set({ waitingUntil: Date.now() + WAIT_MS });
    if (message.type === "cancel") await chrome.storage.local.set({ waitingUntil: 0 });
    if (message.type === "send") {
      const [file] = await chrome.downloads.search({ id: message.id });
      if (!file?.exists) return reply({ ok: false });
      await send(file.id);
    }
    reply({ ok: true });
  })();
  return true; // the answer comes later
});
