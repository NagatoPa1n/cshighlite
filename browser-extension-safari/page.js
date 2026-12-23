// Runs inside the FACEIT page itself, a second way to learn which demo the player asked for (Safari does not always tell
// background.js). It is asleep until the CSHighlite button is pressed, then for one minute looks only for a demo's address
// on FACEIT's file servers, and passes that one address to button.js.
(() => {
  const FOUND = /https:\/\/[\w.-]+\.(?:faceit-cdn\.net|backblazeb2\.com)\/[^\s"'<>\\]+?\.dem(?:\.(?:zst|gz))?(?:\?[^\s"'<>\\]*)?(?=$|[\s"'<>\\])/i;
  let until = 0;
  document.addEventListener("cshighlite:arm", () => { until = Date.now() + 60000; });
  const look = (text) => {
    if (Date.now() > until || !text) return;
    const url = FOUND.exec(String(text).replaceAll("\\u0026", "&").replaceAll("\\/", "/"))?.[0];
    if (!url) return;
    until = 0;
    document.dispatchEvent(new CustomEvent("cshighlite:demo", { detail: url }));
  };
  const awake = () => Date.now() < until;

  const open = window.open;
  window.open = function (url, ...rest) { look(url); return open.call(this, url, ...rest); };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { look(this.href); return click.call(this); };
  document.addEventListener("click", (e) => look(e.target.closest?.("a[href]")?.href), true);
  window.navigation?.addEventListener?.("navigate", (e) => look(e.destination?.url));

  const fetched = window.fetch;
  window.fetch = function (...args) {
    const answer = fetched.apply(this, args);
    if (awake()) answer.then((r) => /json|text\/plain/.test(r.headers.get("content-type") ?? "") && r.clone().text().then(look)).catch(() => {});
    return answer;
  };
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...args) {
    if (awake()) this.addEventListener("load", () => { try { look(this.responseType === "json" ? JSON.stringify(this.response) : this.responseType === "" || this.responseType === "text" ? this.responseText : ""); } catch { /* not readable */ } });
    return send.apply(this, args);
  };
})();
