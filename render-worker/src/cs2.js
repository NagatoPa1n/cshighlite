import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import { config } from "./config.js";
import { log } from "./log.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function isCs2Running() {
  const { stdout } = await promisify(execFile)("tasklist", ["/FI", "IMAGENAME eq cs2.exe", "/NH"]);
  return stdout.toLowerCase().includes("cs2.exe");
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
  }

  async start() {
    if (await isCs2Running()) {
      throw new Error("CS2 is already running on the render machine. Close it so the worker can start its own.");
    }
    const hlae = path.join(config.hlaeDir, "HLAE.exe");
    const hook = path.join(config.hlaeDir, "x64", "AfxHookSource2.dll");
    for (const f of [hlae, hook, config.cs2Exe]) {
      if (!f || !fs.existsSync(f)) throw new Error(`Missing ${f || "cs2.exe (set CS2_EXE)"}`);
    }

    // -insecure keeps VAC off: HLAE must never be used on VAC-secured servers.
    const cs2Args = [
      "-steam", "-insecure", "-novid", "-console", "-window", "-noborder",
      "-w", String(config.width), "-h", String(config.height),
      "-netconport", String(config.netconPort),
      "+sv_lan", "1",
    ].join(" ");
    log("starting CS2 through HLAE");
    const child = spawn(hlae, [
      "-customLoader", "-noGui", "-autoStart",
      "-hookDllPath", hook,
      "-programPath", config.cs2Exe,
      "-cmdLine", cs2Args,
    ], { detached: true, stdio: "ignore" });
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
    await this.waitForOutput(/CSGO_GAME_UI_STATE_MAINMENU/, Math.max(10000, deadline - Date.now()), true);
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
        socket.on("close", () => { this.socket = null; });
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
    return new Promise((resolve, reject) => {
      const w = { pattern, from: this.received, resolve, timer: null };
      w.timer = setTimeout(() => {
        this.waiters = this.waiters.filter((x) => x !== w);
        reject(new Error(`Timed out waiting for CS2 (${pattern})`));
      }, timeoutMs);
      this.waiters.push(w);
    });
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
      for (let i = 0; i < 30 && (await isCs2Running()); i++) await sleep(1000);
    }
    this.socket?.destroy();
    // CS2 sometimes hangs after printing its shutdown messages. Only our own instance is touched:
    // the one started with our -netconport (start() refuses to run when another CS2 is open).
    if (await isCs2Running()) {
      log("CS2 did not exit after quit; closing it");
      await promisify(execFile)("powershell", [
        "-NoProfile", "-Command",
        `Get-CimInstance Win32_Process -Filter "Name='cs2.exe'" | Where-Object { $_.CommandLine -like '*-netconport ${config.netconPort}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`,
      ]).catch((e) => log(`could not close CS2: ${e.message}`));
    }
  }
}
