// Runs on CSHighlite. In the tab the extension opened for a demo, it receives the file and uploads it as the signed-in player.
// The file is kept in memory only. In every other CSHighlite tab it does nothing.
(async () => {
  if (window.top !== window) return;
  const { yes } = (await chrome.runtime.sendMessage({ type: "forMe" }).catch(() => null)) ?? {};
  if (!yes) return;
  const port = chrome.runtime.connect({ name: "carry" });
  const me = await fetch("/api/me", { credentials: "same-origin", cache: "no-store" }).catch(() => null);
  if (!me?.ok) return port.postMessage(me?.status === 401 ? { signin: true } : { failed: `site: ${me?.status ?? "no answer"}` });

  const parts = [];
  port.onMessage.addListener(async (m) => {
    if (m.piece) {
      const s = atob(m.piece), bytes = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
      parts.push(new Blob([bytes])); // blobs can be moved out of memory by the browser
      port.postMessage({ got: true });
    }
    if (m.end) upload(new Blob(parts, { type: "application/octet-stream" }), m.end).then((id) => port.postMessage({ done: id }), (e) => port.postMessage({ failed: `upload: ${e.message}` }));
  });
  port.postMessage({ ready: true });

  async function upload(blob, name) {
    const { token } = await fetch("/api/csrf", { credentials: "same-origin", cache: "no-store" }).then((r) => r.json());
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      let last = -1;
      xhr.open("POST", "/api/matches/upload");
      xhr.setRequestHeader("X-XSRF-TOKEN", token);
      port.postMessage({ put: 0 });
      xhr.upload.onprogress = (e) => {
        const percent = e.lengthComputable ? Math.floor((e.loaded * 100) / e.total) : 0;
        if (percent !== last) port.postMessage({ put: (last = percent) });
      };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve(JSON.parse(xhr.responseText).matchId) : reject(new Error(String(xhr.status))));
      xhr.onerror = () => reject(new Error("network"));
      const form = new FormData();
      form.append("file", blob, name);
      xhr.send(form);
    });
  }
})();
