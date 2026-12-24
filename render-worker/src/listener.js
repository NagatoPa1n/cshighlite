// Whisper kept open as a small local server (whisper-server.exe, next to whisper-cli.exe) while a play's voice clips are
// written down. The model is loaded once instead of for every pass, and the hints arrive as they are: on the command line
// Windows replaces Russian letters with question marks, which made every Russian pass with a hint come back empty.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

/** The server belonging to a whisper-cli, or null when it is not there. */
export function serverFor(cli) {
  if (!cli) return null;
  const file = path.join(path.dirname(cli), path.basename(cli).replace("whisper-cli", "whisper-server"));
  return file !== cli && fs.existsSync(file) ? file : null;
}

/** Starts the server; resolves once the model is loaded. Always call close(). */
export async function openListener(exe, model) {
  const port = await freePort();
  const child = spawn(exe, ["-m", model, "--host", "127.0.0.1", "--port", String(port), "-sns", "-sow", "-ml", "1", "-nlp"],
    { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
  let ended = null;
  let last = "";
  child.stderr.on("data", (d) => { last = (last + d).slice(-600); });
  child.once("error", (e) => { ended = e.message; });
  child.once("exit", (code) => { ended ??= `whisper-server ended (${code}): ${last.trim().split("\n").pop() ?? ""}`; });
  const close = () => { if (ended === null) child.kill(); };
  const url = `http://127.0.0.1:${port}`;
  for (const until = Date.now() + 120000; ;) {
    if (ended !== null) throw new Error(ended);
    if (await fetch(url, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false)) break;
    if (Date.now() > until) { close(); throw new Error("whisper-server did not start within 2 minutes"); }
    await sleep(300);
  }

  /** One clip: { language, words: [{ text, from, to, p }] }. prompt "" = no hint. */
  async function ask(wavFile, language, prompt) {
    if (ended !== null) throw new Error(ended);
    const form = new FormData();
    form.append("file", new Blob([fs.readFileSync(wavFile)], { type: "audio/wav" }), "clip.wav");
    // Every setting is sent every time: some versions keep the ones of the request before.
    const fields = { language, prompt, response_format: "verbose_json", temperature: "0.0", temperature_inc: "0.2", max_len: "1", split_on_word: "true",
      suppress_nst: "true", suppress_non_speech: "true", no_context: "true", no_language_probabilities: "true", translate: "false" };
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    const res = await fetch(`${url}/inference`, { method: "POST", body: form, signal: AbortSignal.timeout(180000) });
    const out = await res.json();
    if (!res.ok || out.error) throw new Error(`whisper-server: ${typeof out.error === "string" ? out.error : res.status}`);
    const words = (out.segments ?? []).map((s) => {
      const ps = (s.words ?? []).map((w) => w.probability).filter((p) => typeof p === "number");
      return { text: String(s.text ?? "").trim(), from: s.start ?? 0, to: s.end ?? s.start ?? 0, p: ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : null };
    }).filter((w) => w.text);
    return { language: String(out.language ?? ""), words };
  }
  return { ask, close };
}
