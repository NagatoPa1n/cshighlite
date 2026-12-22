// Hidden page that carries the demo: reads it, then uploads it as the signed-in player. The file is kept in memory only.
const SITE = "https://cshighlite.uz";
const tell = (m) => chrome.runtime.sendMessage({ from: "worker", ...m }).catch(() => {});
let lastAt = 0, lastPercent = -1;
function progress(phase, loaded, total) {
  const percent = total ? Math.floor((loaded * 100) / total) : 0;
  if (percent === lastPercent && Date.now() - lastAt < 20000) return;
  if (Date.now() - lastAt < 250 && percent < 100) return;
  lastAt = Date.now(); lastPercent = percent;
  tell({ event: "progress", phase, percent });
}

async function read(url) {
  const res = await fetch(url, { credentials: "omit" });
  if (!res.ok) throw Object.assign(new Error("demo"), { status: 0 });
  tell({ event: "got" });
  const total = Number(res.headers.get("content-length")) || 0;
  const parts = [];
  let size = 0;
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    progress("get", size, total);
  }
  return new Blob(parts, { type: "application/octet-stream" });
}

async function send(blob, name) {
  const csrf = await fetch(`${SITE}/api/csrf`, { credentials: "include" }).then((r) => r.json());
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${SITE}/api/matches/upload`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("X-XSRF-TOKEN", csrf.token);
    xhr.upload.onprogress = (e) => progress("put", e.loaded, e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve(JSON.parse(xhr.responseText)) : reject(Object.assign(new Error("upload"), { status: xhr.status })));
    xhr.onerror = () => reject(Object.assign(new Error("upload"), { status: 0 }));
    const form = new FormData();
    form.append("file", blob, name);
    xhr.send(form);
  });
}

chrome.runtime.onMessage.addListener((m) => {
  if (m.to !== "worker") return;
  (async () => {
    try {
      const { matchId } = await send(await read(m.url), m.name);
      tell({ event: "done", matchId });
    } catch (e) {
      tell({ event: "failed", status: e.status ?? 0 });
    }
  })();
});
