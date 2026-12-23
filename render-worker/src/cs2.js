import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import { config } from "./config.js";
import { log } from "./log.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Whether any cs2.exe is running. tasklist occasionally fails on a busy machine (WMI hiccups,
 * nonzero exit with no output), so it is retried, then PowerShell is asked instead. If every way
 * fails this returns false rather than failing the render: starting CS2 or connecting to its
 * console will report a real problem anyway.
 */
async function isRunning(image) {
  const exec = promisify(execFile);
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const { stdout } = await exec("tasklist", ["/FI", `IMAGENAME eq ${image}`, "/NH"], { windowsHide: true, timeout: 15000 });
      return stdout.toLowerCase().includes(image.toLowerCase());
    } catch (e) {
      lastError = e;
      await sleep(1000 * attempt);
    }
  }
  try {
    const { stdout } = await exec("powershell", [
      "-NoProfile", "-Command", `if (Get-Process ${image.replace(/\\.exe$/i, "")} -ErrorAction SilentlyContinue) { 'yes' } else { 'no' }`,
    ], { windowsHide: true, timeout: 20000 });
    return stdout.trim() === "yes";
  } catch (e) {
    log(`could not check whether ${image} is running (tasklist: ${lastError?.message?.split("\n")[0]}; powershell: ${e.message.split("\n")[0]}); assuming it is not`);
    return false;
  }
}

export function isCs2Running() {
  return isRunning("cs2.exe");
}

/**
 * CS2 quits at once when the Steam client is not running ("Failed to connect with local Steam
 * Client process"). Start Steam quietly if it is closed and give it time to sign in.
 */
export async function ensureSteam() {
  if (await isRunning("steam.exe")) return;
  if (!config.steamExe || !fs.existsSync(config.steamExe)) {
    throw new Error("Steam is not running and steam.exe was not found (set STEAM_EXE). Open Steam and try again.");
  }
  log("Steam is not running: starting it");
  const child = spawn(config.steamExe, ["-silent"], { detached: true, stdio: "ignore" });
  child.unref();
  const deadline = Date.now() + 90000;
  while (!(await isRunning("steam.exe"))) {
    if (Date.now() > deadline) throw new Error("Steam did not start within 90s. Open Steam, sign in, and try again.");
    await sleep(3000);
  }
  // The process appears long before Steam has signed in and CS2 can talk to it.
  await sleep(30000);
  log("Steam started");
}

/** True when something answers on our CS2 console port: then the open CS2 is one the worker started. */
function consoleOpen() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port: config.netconPort });
    const done = (ok) => { socket.destroy(); resolve(ok); };
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.setTimeout(3000, () => done(false));
  });
}

/** CS2 this worker started and could not close yet: never the player's own game. */
let oursOpen = false;

async function gone(seconds) {
  for (let i = 0; i < seconds; i++) {
    if (!(await isCs2Running())) return true;
    await sleep(1000);
  }
  return !(await isCs2Running());
}

/**
 * Closes the render CS2 by force. A frozen CS2 that has administrator rights can only be closed with them:
 * then Windows asks once ("Do you want to allow this app..."), and nobody answering is fine too.
 */
async function forceClose() {
  const exec = promisify(execFile);
  await exec("taskkill", ["/im", "cs2.exe", "/t", "/f"], { windowsHide: true, timeout: 20000 }).catch(() => {});
  if (await gone(10)) return true;
  log("CS2 is frozen and Windows does not let the worker close it. If Windows asks for permission now, press Yes");
  await exec("powershell", ["-NoProfile", "-Command",
    "Start-Process taskkill -ArgumentList '/im cs2.exe /f' -Verb RunAs -WindowStyle Hidden -Wait"], { windowsHide: true, timeout: 120000 }).catch(() => {});
  return gone(10);
}

/**
 * A CS2 is open before a job starts. If it is a render CS2 left over from an earlier job (this worker
 * started it, or its console port answers), close it: "quit" through the console first, then by force.
 * A CS2 the user is playing is never touched: the job waits a while for them to finish.
 */
async function closeLeftoverCs2() {
  if (!oursOpen && !(await consoleOpen())) {
    log("CS2 is open and not from the renderer: waiting up to 10 minutes for it to be closed");
    if (await gone(10 * 60)) return sleep(5000);
    throw new Error("CS2 was open on the render machine for 10 minutes. Close it, then make the video again.");
  }
  log("a CS2 from an earlier render is still open: closing it");
  await new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port: config.netconPort }, () => {
      socket.write("quit\n", () => setTimeout(() => { socket.destroy(); resolve(); }, 500));
    });
    socket.once("error", () => resolve());
    socket.setTimeout(5000, () => { socket.destroy(); resolve(); });
  });
  if (!(await gone(15)) && !(await forceClose())) {
    // Rather wait than fail every video in the queue one after the other.
    log("CS2 is still stuck: waiting up to 10 minutes. Close it in Task Manager (cs2.exe, End task) or run stop-render.bat");
    if (!(await gone(10 * 60))) throw new Error("CS2 is stuck on the render machine. Close it in Task Manager, then make the video again.");
  }
  oursOpen = false;
  await sleep(5000); // let Steam notice the game has closed
  log("leftover CS2 closed");
}

/**
 * A CS2 instance started through HLAE (needed for mirv_streams recording) and controlled
 * through CS2's network console (-netconport). Everything the console prints is kept in a log
 * file so recording problems can be looked at afterwards.
 */
export class Cs2 {
  constructor(logFile) {
    this.logFile = logFile;
    this.socket = null;
    // Last 200k characters of console output; received counts every character ever seen, so wait
    // positions stay valid after old output is trimmed from the front of the buffer.
    this.buffer = "";
    this.received = 0;
    this.waiters = [];
    this.started = false;
    this.frozen = false;
  }

  /** Starts CS2 through HLAE in a borderless window of width x height (the recording size). */
  async start(width = config.width, height = config.height) {
    if (await isCs2Running()) await closeLeftoverCs2();
    await ensureSteam();
    const hlae = path.join(config.hlaeDir, "HLAE.exe");
    const hook = path.join(config.hlaeDir, "x64", "AfxHookSource2.dll");
    for (const f of [hlae, hook, config.cs2Exe]) {
      if (!f || !fs.existsSync(f)) throw new Error(`Missing ${f || "cs2.exe (set CS2_EXE)"}`);
    }

    // -insecure keeps VAC off: HLAE must never be used on VAC-secured servers.
    const cs2Args = [
      "-steam", "-insecure", "-novid", "-console", "-window", "-noborder",
      "-w", String(width), "-h", String(height),
      "-netconport", String(config.netconPort),
      "+sv_lan", "1",
    ].join(" ");
    this.buffer = ""; // started again after a freeze: the old "main menu" message must not count
    this.frozen = false;
    this.started = oursOpen = true;
    log("starting CS2 through HLAE");
    const child = spawn(hlae, [
      "-customLoader", "-noGui", "-autoStart",
      "-hookDllPath", hook,
      "-programPath", config.cs2Exe,
      "-cmdLine", cs2Args,
    ], {
      detached: true,
      stdio: "ignore",
      // The window must not minimize itself when another window is clicked: minimized, CS2 can't draw and may freeze.
      env: { ...process.env, SDL_VIDEO_MINIMIZE_ON_FOCUS_LOSS: "0" },
    });
    child.unref();

    // Wait until the console port accepts connections.
    const deadline = Date.now() + config.cs2StartTimeoutMs;
    while (!this.socket) {
      if (Date.now() > deadline) {
        throw new Error(`CS2 did not open its console port ${config.netconPort} within ${config.cs2StartTimeoutMs / 1000}s`);
      }
      try {
        await this.connect();
      } catch {
        await sleep(2000);
      }
    }
    log("connected to CS2 console, waiting for the main menu");

    // The port opens long before the game is ready; commands sent earlier run late or not at all.
    // Stop at once if CS2 says it cannot reach Steam (it quits after that) instead of waiting minutes.
    await this.waitForOutput(/CSGO_GAME_UI_STATE_MAINMENU|Steam is probably not running|Failed to connect with local Steam Client/,
      Math.max(10000, deadline - Date.now()), true);
    if (!/CSGO_GAME_UI_STATE_MAINMENU/.test(this.buffer)) {
      throw new Error("CS2 could not connect to Steam. Make sure Steam is open and signed in, then try again.");
    }
    await sleep(3000);
    await this.run("echo ready", 60000);
    log("CS2 is ready");
  }

  connect() {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: "127.0.0.1", port: config.netconPort });
      socket.once("connect", () => {
        this.socket = socket;
        socket.setEncoding("utf8");
        socket.on("data", (chunk) => this.onData(chunk));
        socket.on("close", () => {
          this.socket = null;
          // CS2 exited or crashed: fail everything still waiting for output now instead of at its timeout.
          const waiting = this.waiters;
          this.waiters = [];
          for (const w of waiting) {
            clearTimeout(w.timer);
            w.reject(new Error("Lost connection to the CS2 console: CS2 closed or crashed (see cs2-console.log)"));
          }
        });
        resolve();
      });
      socket.once("error", reject);
    });
  }

  onData(chunk) {
    fs.appendFileSync(this.logFile, chunk);
    this.received += chunk.length;
    this.buffer = (this.buffer + chunk).slice(-200_000);
    const bufferStart = this.received - this.buffer.length;
    for (const w of [...this.waiters]) {
      if (w.pattern.test(this.buffer.slice(Math.max(0, w.from - bufferStart)))) {
        this.waiters = this.waiters.filter((x) => x !== w);
        clearTimeout(w.timer);
        w.resolve();
      }
    }
  }

  send(command) {
    if (!this.socket) throw new Error("Lost connection to the CS2 console");
    fs.appendFileSync(this.logFile, `\n>>> ${command}\n`);
    this.socket.write(command + "\n");
  }

  /** Resolves when the console prints something matching the pattern (after this call, or ever if includePast). */
  waitForOutput(pattern, timeoutMs, includePast = false) {
    if (includePast && pattern.test(this.buffer)) return Promise.resolve();
    const promise = new Promise((resolve, reject) => {
      if (!this.socket) {
        reject(new Error("Lost connection to the CS2 console"));
        return;
      }
      const w = { pattern, from: this.received, resolve, reject, timer: null };
      w.timer = setTimeout(() => {
        this.waiters = this.waiters.filter((x) => x !== w);
        // CS2's window not shown (screen off or locked, window minimized): every frame waits for Windows.
        const hidden = (this.buffer.match(/QueuePresentAndWait\(\) looped/g) ?? []).length > 3;
        reject(new Error(hidden
          ? "CS2 could not draw: its window was not on screen (screen off or locked, or CS2 minimized). Keep the PC unlocked with CS2 visible while it renders, then try again."
          : `Timed out waiting for CS2 (${pattern})`));
      }, timeoutMs);
      this.waiters.push(w);
    });
    // A wait can be left behind when the command after it fails (e.g. send() throws because CS2
    // crashed). Its later rejection must not count as unhandled: that would kill the whole worker.
    // Callers that await the promise still get the error.
    promise.catch(() => {});
    return promise;
  }

  /**
   * Runs until `done` settles, asking CS2 every 15 s whether it is alive. A CS2 that does not answer for
   * 90 s is frozen (usually its window was minimized): fails with a CS2_FROZEN error instead of waiting for minutes.
   */
  async alive(done) {
    let over = false;
    const end = done.finally(() => { over = true; });
    const watch = (async () => {
      while (!over) {
        for (let i = 0; i < 15 && !over; i++) await sleep(1000);
        if (over) return;
        try {
          await this.run("echo alive", 90000);
        } catch (e) {
          if (over || /Lost connection/.test(e.message)) return; // `done` reports a crash itself
          this.frozen = true;
          throw Object.assign(new Error("CS2 froze while recording (its window was probably minimized or covered). Keep CS2 open and don't click it while it renders."), { code: "CS2_FROZEN" });
        }
      }
    })();
    watch.catch(() => {});
    await Promise.race([end, watch.then(() => end)]);
  }

  /** Sends a command followed by an echo marker and waits for the marker, so commands run in order. */
  async run(command, timeoutMs = 60000) {
    const marker = `CSHL_${Math.random().toString(36).slice(2, 10)}`;
    const done = this.waitForOutput(new RegExp(marker), timeoutMs);
    this.send(command);
    this.send(`echo ${marker}`);
    await done;
  }

  async quit() {
    if (this.socket) {
      try {
        this.send("quit");
      } catch {
        // already gone
      }
      await gone(this.frozen ? 5 : 30); // a frozen CS2 will not quit by itself
    }
    this.socket?.destroy();
    this.socket = null;
    // CS2 sometimes hangs after printing its shutdown messages, or was frozen before. Only our own instance is
    // touched: start() never starts one while another CS2 is open.
    if (this.started && (await isCs2Running())) {
      log("CS2 did not exit after quit; closing it");
      if (!(await forceClose())) {
        log("CS2 is still open; the next job will try again");
        return;
      }
    }
    if (this.started) oursOpen = false;
    this.started = false;
  }
}
