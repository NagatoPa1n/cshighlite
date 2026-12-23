import fs from "node:fs";

/**
 * Steady progress for one job. CS2 and FFmpeg work for minutes without saying how far they are, so each step
 * gets a share of the bar by its expected time, and the percent moves through that share by the clock.
 * It slows down when a step takes longer than expected and never reaches the next step's share before that step starts.
 * How long the steps really take on this PC is remembered in `file`, so the estimate gets better with every video.
 */
export class Progress {
  /**
   * steps: [{ name, status, seconds }] in order. report(status, percent) is called when the whole percent changes.
   * clock: only for tests.
   */
  constructor(steps, report, file, clock = { now: () => Date.now(), every: setInterval, stop: clearInterval }) {
    this.report = report;
    this.file = file;
    this.clock = clock;
    this.known = readTimings(file);
    this.steps = steps.map((s) => ({ ...s, expected: Math.max(1, s.seconds * (this.known[s.name] ?? 1)) }));
    const total = this.steps.reduce((sum, s) => sum + s.expected, 0);
    let at = 1;
    for (const s of this.steps) {
      s.from = at;
      at += (s.expected / total) * 98; // 1..99; 100 is "done"
      s.to = at;
    }
    this.index = -1;
    this.last = 0;
    this.measured = {};
  }

  /** The next step starts now (the one before it is finished). */
  next() {
    this.measure();
    this.index = Math.min(this.index + 1, this.steps.length - 1);
    this.started = this.clock.now();
    this.tick();
    this.timer ??= this.clock.every(() => this.tick(), 1000);
  }

  tick() {
    const s = this.steps[this.index];
    const x = (this.clock.now() - this.started) / 1000 / s.expected;
    // Even speed for the first 80 % of the expected time, then slower and slower.
    const part = x <= 0.8 ? x : 1 - 0.2 / (1 + (x - 0.8) / 0.2);
    const percent = Math.min(99, Math.max(this.last, Math.floor(s.from + (s.to - s.from) * part)));
    if (percent === this.last && s.status === this.status) return;
    this.last = percent;
    this.status = s.status;
    this.report(s.status, percent);
  }

  /** Remembers how long the current step took compared with the plain guess. */
  measure() {
    const s = this.steps[this.index];
    if (!s) return;
    const m = (this.measured[s.name] ??= { real: 0, guess: 0 });
    m.real += (this.clock.now() - this.started) / 1000;
    m.guess += s.seconds;
  }

  /** Always call this at the end; ok = the whole video was made, so its timings are worth keeping. */
  stop(ok) {
    if (this.timer) this.clock.stop(this.timer);
    this.timer = null;
    if (!ok) return;
    this.measure();
    for (const [name, m] of Object.entries(this.measured)) {
      const ratio = Math.min(20, Math.max(0.05, m.real / m.guess));
      this.known[name] = Number((this.known[name] ? this.known[name] * 0.6 + ratio * 0.4 : ratio).toFixed(3));
    }
    try {
      fs.writeFileSync(this.file, JSON.stringify(this.known, null, 2));
    } catch { /* only a better guess next time */ }
  }
}

function readTimings(file) {
  try {
    const known = JSON.parse(fs.readFileSync(file, "utf8"));
    return Object.fromEntries(Object.entries(known).filter(([, v]) => Number.isFinite(v) && v > 0));
  } catch {
    return {};
  }
}

const TICKS = 64;
/** Length of a segment in seconds of video. */
function length(segment) {
  const parts = segment.parts?.length ? segment.parts : [[segment.startTick, segment.endTick]];
  const seconds = parts.reduce((sum, [a, b]) => sum + Math.max(0, b - a), 0) / TICKS;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 15;
}

/** The steps of one job with a plain guess of their time (measured on this PC: 35 s of 2K with motion blur, about 4 minutes). */
export function jobSteps(segments, demoCount, frames) {
  const heavy = frames / 60; // twice the recorded frames take about twice as long
  const total = segments.reduce((sum, s) => sum + length(s), 0);
  return [
    { name: "demos", status: "RECORDING", seconds: 6 * demoCount },
    { name: "start", status: "RECORDING", seconds: 40 },
    ...segments.map((s) => ({ name: "record", status: "RECORDING", seconds: 14 + length(s) * 1.4 * heavy })),
    ...segments.map((s) => ({ name: "edit", status: "ENCODING", seconds: 4 + length(s) * 0.9 * heavy })),
    { name: "finish", status: "ENCODING", seconds: 8 + total * (segments.length > 1 ? 0.9 : 0.4) }, // several pieces are joined and encoded again
    { name: "upload", status: "ENCODING", seconds: 8 + total * 0.5 },
  ];
}
