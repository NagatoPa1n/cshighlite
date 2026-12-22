"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import RenderOptionsForm, { DEFAULT_CLIP_STYLE_OPTIONS } from "@/components/RenderOptionsForm";
import { useI18n } from "@/lib/i18n";
import { highlightTitle } from "@/lib/i18n/highlight";
import { MAP_OVERVIEWS, radarImageUrl } from "@/lib/maps";
import type { CutRequest, Highlight, RenderOptions, Replay, ReplayRound } from "@/lib/types";

const T_COLOR = "#e8b04b";
const CT_COLOR = "#5aa9ff";
const ACCENT = "#ff5a00";
const SIZE = 1024; // the canvas is drawn in map-picture pixels and scaled by CSS
const ROUND_SECONDS = 115; // round timer after freeze time (1:55)
const BOMB_SECONDS = 40;
const SPEEDS = [0.5, 1, 2, 4];
const VALUES = 6; // numbers per player in a frame: x, y, yaw, hp, weapon, flags
const FLAG_FLASHED = 1;
const FLAG_DEFUSING = 2;
const FLAG_BOMB = 4;
const CUT_MIN_SECONDS = 2;
const CUT_MAX_SECONDS = 60;

interface Props {
  replay: Replay;
  matchId: string;
  /** The signed-in player, to ring their dot and colour rounds won / lost. */
  mySteamId: string | null;
  /** The player's own highlights in this match, for "Jump to your highlights". */
  highlights: Highlight[];
  initialRound?: number;
  /** Saves and renders a clip cut by hand; resolves when the render has started. */
  onRenderCut?: (cut: CutRequest, options: RenderOptions) => Promise<void>;
}

type ToPixel = (x: number, y: number) => [number, number];

/**
 * Drops rounds played before a restart (knife round, "live on 3"): the round count starts again
 * after one, so a round that a later round's number doesn't exceed never counted. The parser
 * does this itself now; this covers replays stored before it did.
 */
function countedRounds(rounds: ReplayRound[]): ReplayRound[] {
  let lowest = Infinity;
  const kept: ReplayRound[] = [];
  for (let i = rounds.length - 1; i >= 0; i--) {
    if (rounds[i].n < lowest) {
      kept.push(rounds[i]);
      lowest = rounds[i].n;
    }
  }
  return kept.reverse();
}

export default function ReplayViewer({ replay, matchId, mySteamId, highlights, initialRound, onRenderCut }: Props) {
  const { t: tx } = useI18n();
  const rv = tx.rv;
  const rounds = useMemo(() => countedRounds(replay.rounds), [replay.rounds]);
  const [roundIdx, setRoundIdx] = useState(() => {
    const i = rounds.findIndex((r) => r.n === initialRound);
    return i >= 0 ? i : 0;
  });
  const round = rounds[roundIdx];
  const length = Math.max(1, round.end - round.start); // ticks
  const [t, setT] = useState(0); // ticks since the round's start
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [radar, setRadar] = useState<HTMLImageElement | null>(null);
  // Cutting a clip: a start and end on this round's timeline (ticks since round start).
  const [cut, setCut] = useState<{ from: number; to: number } | null>(null);
  const [povIdx, setPovIdx] = useState<number>(-1);
  const [cutTitle, setCutTitle] = useState("");
  const [cutOptions, setCutOptions] = useState<RenderOptions>(DEFAULT_CLIP_STYLE_OPTIONS);
  const [cutBusy, setCutBusy] = useState(false);
  const [cutError, setCutError] = useState<string | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const me = useMemo(() => replay.players.findIndex((p) => p.steamId === mySteamId), [replay, mySteamId]);
  const toPx = useMemo(() => makeTransform(replay), [replay]);
  const walkLayer = useMemo(() => (typeof document === "undefined" ? null : drawWalkLayer(replay, toPx)), [replay, toPx]);

  // The map picture, if it's in public/radar; otherwise the walk layer stands in for it.
  useEffect(() => {
    setRadar(null);
    if (!MAP_OVERVIEWS[replay.map]) return;
    const img = new Image();
    img.onload = () => setRadar(img);
    img.src = radarImageUrl(replay.map);
  }, [replay.map]);

  // Playback: advance by real time × speed.
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const dt = ((now - last) / 1000) * replay.tickRate * speed;
      last = now;
      setT((prev) => {
        const next = prev + dt;
        const stopAt = cut && prev < cut.to ? cut.to : length;
        if (next >= stopAt) {
          setPlaying(false);
          return stopAt;
        }
        return next;
      });
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, length, replay.tickRate, cut]);

  const goToRound = useCallback((idx: number, at = 0, play = false) => {
    if (idx < 0 || idx >= rounds.length) return;
    setRoundIdx(idx);
    setT(at);
    setPlaying(play);
    setCut(null);
    setCutError(null);
  }, [rounds.length]);

  const state = useMemo(() => roundState(replay, round, t), [replay, round, t]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    draw(ctx, replay, round, t, state, toPx, radar, walkLayer, me);
  }, [replay, round, t, state, toPx, radar, walkLayer, me]);

  const tick = round.start + t;
  const myTeam = (r: ReplayRound) => r.players.find((p) => p.p === me)?.team ?? null;
  const highlightRounds = new Set(highlights.map((h) => h.round));
  const myKills = me >= 0 ? round.kills.filter((k) => k.a === me && k.v !== me) : [];
  const band = myKills.length >= 2 || (myKills.length === 1 && highlightRounds.has(round.n))
    ? { from: Math.max(0, myKills[0].tick - round.start - 3 * replay.tickRate), to: myKills[myKills.length - 1].tick - round.start + replay.tickRate }
    : null;

  const planted = round.bomb && tick >= round.bomb.plant && !round.bomb.defused && !round.bomb.exploded;
  const bombLeft = round.bomb ? BOMB_SECONDS - (tick - round.bomb.plant) / replay.tickRate : 0;
  const clock = planted ? clockText(bombLeft) : clockText(ROUND_SECONDS - t / replay.tickRate);
  const feed = round.kills.filter((k) => k.tick <= tick).slice(-5);

  const jumps = [...highlights].sort((a, b) => a.round - b.round).map((h) => {
    const idx = rounds.findIndex((r) => r.n === h.round);
    const r = rounds[idx];
    const first = r?.kills.find((k) => k.a === me);
    const at = r && first ? Math.max(0, first.tick - r.start - 3 * replay.tickRate) : 0;
    return { h, idx, at };
  }).filter((j) => j.idx >= 0);

  function onKey(e: React.KeyboardEvent) {
    if ((e.target as HTMLElement).tagName === "INPUT" && e.key !== " ") return;
    if (e.key === " ") {
      e.preventDefault();
      setPlaying((p) => !p);
    } else if (e.key === "ArrowRight") {
      setT((v) => Math.min(length, v + 5 * replay.tickRate));
    } else if (e.key === "ArrowLeft") {
      setT((v) => Math.max(0, v - 5 * replay.tickRate));
    }
  }

  const name = (i: number) => (i >= 0 ? replay.players[i]?.name ?? "?" : rv.world);
  const teamOf = (i: number) => round.players.find((p) => p.p === i)?.team;

  // ---- cutting a clip ----
  const tr = replay.tickRate;
  const cutSeconds = cut ? (cut.to - cut.from) / tr : 0;
  const cutValid = cutSeconds >= CUT_MIN_SECONDS && cutSeconds <= CUT_MAX_SECONDS;
  const povKills = cut && povIdx >= 0
    ? round.kills.filter((k) => k.a === povIdx && k.v !== povIdx && k.tick - round.start >= cut.from && k.tick - round.start <= cut.to).length
    : 0;

  function startCut() {
    const from = Math.max(0, Math.round(t - 5 * tr));
    const to = Math.min(length, Math.max(Math.round(t + 5 * tr), from + CUT_MIN_SECONDS * tr));
    setCut({ from, to });
    setPovIdx(round.players.some((p) => p.p === me) ? me : round.players[0]?.p ?? -1);
    setCutError(null);
    setPlaying(false);
  }

  function setCutEdge(edge: "from" | "to", value: number) {
    const v = Math.max(0, Math.min(length, Math.round(value)));
    setCut((c) => {
      if (!c) return c;
      return edge === "from" ? { from: Math.min(v, c.to - tr), to: c.to } : { from: c.from, to: Math.max(v, c.from + tr) };
    });
  }

  function dragProps(edge: "from" | "to") {
    const move = (e: React.PointerEvent<HTMLButtonElement>) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const value = ((e.clientX - rect.left) / rect.width) * length;
      setCutEdge(edge, value);
      setT(Math.max(0, Math.min(length, value)));
    };
    return {
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setPlaying(false);
      },
      onPointerMove: move,
      onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        e.stopPropagation();
        if (!cut) return;
        setCutEdge(edge, cut[edge] + (e.key === "ArrowRight" ? tr : -tr));
      },
    };
  }

  async function renderCut() {
    if (!cut || !onRenderCut || povIdx < 0) return;
    setCutBusy(true);
    setCutError(null);
    try {
      await onRenderCut({
        round: round.n,
        startTick: round.start + cut.from,
        endTick: round.start + cut.to,
        steamId: replay.players[povIdx].steamId,
        title: cutTitle.trim() || undefined,
      }, cutOptions);
    } catch (e) {
      setCutError((e as Error).message);
      setCutBusy(false);
    }
  }

  return (
    <div className="rp" onKeyDown={onKey}>
      <div className="rp-rounds" aria-label={rv.rounds}>
        {rounds.map((r, i) => {
          const mine = myTeam(r);
          const good = mine ? r.winner === mine : r.winner === "CT";
          return (
            <button
              key={r.n}
              type="button"
              className={`rp-round ${good ? "won" : "lost"} ${mine ? "" : "neutral"} ${i === roundIdx ? "on" : ""}`}
              onClick={() => goToRound(i)}
              aria-pressed={i === roundIdx}
              aria-label={rv.roundAria(r.n, r.winner === "T" ? rv.t : rv.ct, highlightRounds.has(r.n))}
              title={rv.roundTitle(r.n, r.winner === "T" ? rv.t : rv.ct)}
            >
              {r.n}
              {highlightRounds.has(r.n) && <span className="rp-round-dot" />}
            </button>
          );
        })}
        <span className="rp-legend"><span className="rp-round-dot static" />{rv.legend}</span>
      </div>

      <div className="rp-main">
        <TeamPanel title="T" color={T_COLOR} side="T" round={round} state={state} replay={replay} me={me} />

        <div className="rp-center">
          <div className="rp-map">
            <canvas
              ref={canvasRef}
              width={SIZE}
              height={SIZE}
              role="img"
              aria-label={rv.mapAria(round.n)}
            />
            <div className="rp-clock">
              <span>{planted ? rv.bomb : tx.common.round(round.n)}</span>
              <b className={planted ? "bomb" : ""}>{clock}</b>
            </div>
            <div className="rp-feed" aria-label={rv.killFeed}>
              {feed.map((k, i) => (
                <div key={`${k.tick}-${i}`} className={`rp-kill ${k.a === me && me >= 0 ? "mine" : ""}`}>
                  <b style={{ color: teamOf(k.a) === "T" ? T_COLOR : CT_COLOR }}>{name(k.a)}</b>
                  <span className="rp-weapon">{k.w}{k.hs ? " · HS" : ""}{k.wb ? ` · ${rv.wall}` : ""}</span>
                  <b style={{ color: teamOf(k.v) === "T" ? T_COLOR : CT_COLOR }}>{name(k.v)}</b>
                </div>
              ))}
            </div>
            {t >= length && (
              <div className="rp-result">
                <b style={{ color: round.winner === "T" ? T_COLOR : CT_COLOR }}>
                  {round.winner === "T" ? rv.tWin : rv.ctWin}
                </b>
              </div>
            )}
          </div>

          <section className="rp-controls panel" aria-label={rv.controls}>
            <div className="rp-track" ref={trackRef}>
              <div className="rp-track-line" />
              {cut && (
                <>
                  <div className="rp-cut-range" style={{ left: `${(cut.from / length) * 100}%`, width: `${((cut.to - cut.from) / length) * 100}%` }} />
                  <button type="button" className="rp-cut-handle" style={{ left: `${(cut.from / length) * 100}%` }}
                          aria-label={rv.clipStart(clockText(cut.from / tr))} title={rv.dragStart} {...dragProps("from")} />
                  <button type="button" className="rp-cut-handle" style={{ left: `${(cut.to / length) * 100}%` }}
                          aria-label={rv.clipEnd(clockText(cut.to / tr))} title={rv.dragEnd} {...dragProps("to")} />
                </>
              )}
              {band && !cut && (
                <div
                  className="rp-band"
                  style={{ left: `${(band.from / length) * 100}%`, width: `${((band.to - band.from) / length) * 100}%` }}
                  title={rv.yourHighlight}
                />
              )}
              {round.kills.map((k, i) => (
                <span
                  key={i}
                  className="rp-mark"
                  style={{ left: `${((k.tick - round.start) / length) * 100}%`, background: teamOf(k.a) === "T" ? T_COLOR : CT_COLOR }}
                  title={rv.killed(name(k.a), name(k.v))}
                />
              ))}
              {round.bomb && (
                <span className="rp-mark bomb" style={{ left: `${((round.bomb.plant - round.start) / length) * 100}%` }} title={rv.bombPlanted} />
              )}
            </div>
            <input
              type="range"
              min={0}
              max={length}
              step={1}
              value={Math.round(t)}
              onChange={(e) => setT(Number(e.target.value))}
              aria-label={rv.roundTime}
              className="rp-range"
            />
            <div className="rp-buttons">
              <button type="button" className="rp-icon" onClick={() => goToRound(roundIdx - 1)} disabled={roundIdx === 0} aria-label={rv.prevRound}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M18 6L9 12l9 6zM6 6v12" /></svg>
              </button>
              <button
                type="button"
                className="rp-play"
                onClick={() => {
                  if (t >= length) setT(0);
                  setPlaying((p) => !p);
                }}
                aria-label={playing ? rv.pause : rv.play}
              >
                {playing ? (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" /><rect x="14" y="5" width="4" height="14" /></svg>
                ) : (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>
                )}
              </button>
              <button type="button" className="rp-icon" onClick={() => goToRound(roundIdx + 1)} disabled={roundIdx === rounds.length - 1} aria-label={rv.nextRound}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l9 6-9 6zM18 6v12" /></svg>
              </button>
              <span className="rp-time">{clockText(t / replay.tickRate)} / {clockText(length / replay.tickRate)}</span>
              {onRenderCut && (
                <button type="button" className={`rp-cut-toggle ${cut ? "on" : ""}`} aria-pressed={!!cut}
                        onClick={() => (cut ? setCut(null) : startCut())}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12" />
                  </svg>
                  {cut ? rv.cancelCut : rv.cut}
                </button>
              )}
              <div className="rp-speeds" role="group" aria-label={rv.speed}>
                {SPEEDS.map((s) => (
                  <button key={s} type="button" className={speed === s ? "on" : ""} aria-pressed={speed === s} onClick={() => setSpeed(s)}>
                    {s}×
                  </button>
                ))}
              </div>
            </div>
          </section>

          {cut && onRenderCut && (
            <section className="rp-cut-panel panel" aria-label={rv.cut}>
              <div className="rp-cut-head">
                <h2>{rv.cut}</h2>
                <span className="muted small">{rv.cutHint(round.n)}</span>
              </div>
              <div className="rp-cut-times">
                {(["from", "to"] as const).map((edge) => (
                  <div key={edge} className="rp-cut-time">
                    <span>{edge === "from" ? rv.start : rv.end}</span>
                    <b>{clockText(cut[edge] / tr)}</b>
                    <div className="rp-nudge">
                      <button type="button" onClick={() => setCutEdge(edge, cut[edge] - tr)} aria-label={rv.earlier(edge === "from" ? rv.start : rv.end)}>{rv.minus1}</button>
                      <button type="button" onClick={() => setCutEdge(edge, t)}>{rv.setNow}</button>
                      <button type="button" onClick={() => setCutEdge(edge, cut[edge] + tr)} aria-label={rv.later(edge === "from" ? rv.start : rv.end)}>{rv.plus1}</button>
                    </div>
                  </div>
                ))}
                <div className="rp-cut-time">
                  <span>{rv.length}</span>
                  <b className={cutValid ? "" : "bad"}>{Math.round(cutSeconds)} {tx.common.seconds}</b>
                  <span className="rp-cut-kills">{rv.killsInCut(povKills)}</span>
                </div>
              </div>
              {!cutValid && <p className="rp-cut-warn">{rv.cutWarn(CUT_MIN_SECONDS, CUT_MAX_SECONDS)}</p>}
              <div className="rp-cut-fields">
                <label className="field">
                  <span className="field-label">{rv.whoseEyes}</span>
                  <select value={povIdx} onChange={(e) => setPovIdx(Number(e.target.value))}>
                    {round.players.map((rp) => (
                      <option key={rp.p} value={rp.p}>
                        {replay.players[rp.p]?.name ?? "?"} · {rp.team}{rp.p === me ? rv.you : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">{rv.title}</span>
                  <input value={cutTitle} maxLength={120} onChange={(e) => setCutTitle(e.target.value)} placeholder={rv.titlePlaceholder(round.n)} />
                </label>
              </div>
              <RenderOptionsForm value={cutOptions} onChange={setCutOptions} />
              {cutError && <div className="alert alert-bad">{cutError}</div>}
              <div className="rp-cut-actions">
                <button type="button" className="btn btn-ghost" onClick={() => { setT(cut.from); setPlaying(true); }}>
                  {rv.preview}
                </button>
                <button type="button" className="btn" onClick={renderCut} disabled={!cutValid || cutBusy || povIdx < 0}>
                  {cutBusy ? tx.common.starting : rv.renderThis}
                </button>
              </div>
            </section>
          )}

          {jumps.length > 0 && (
            <section className="rp-jumps">
              <div className="rp-jumps-head">
                <h2>{rv.jump}</h2>
                <Link href={`/matches/${matchId}`} className="btn btn-sm">{rv.makeClips}</Link>
              </div>
              <div className="rp-jump-list">
                {jumps.map(({ h, idx, at }) => (
                  <button key={h.id} type="button" className={`rp-jump ${idx === roundIdx ? "on" : ""}`} onClick={() => goToRound(idx, at, true)}>
                    <span className={`rp-jump-tag ${h.type === "ACE" ? "ace" : ""}`}>{h.label}</span>
                    <span className="rp-jump-text">
                      <b>{highlightTitle(h.title, tx)}</b>
                      <span>{tx.common.round(h.round)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        <TeamPanel title="CT" color={CT_COLOR} side="CT" round={round} state={state} replay={replay} me={me} />
      </div>
    </div>
  );
}

/* ---------- side panels ---------- */

function TeamPanel({ title, color, side, round, state, replay, me }: {
  title: string; color: string; side: string; round: ReplayRound; state: PlayerState[]; replay: Replay; me: number;
}) {
  const { t: tx } = useI18n();
  const rows = round.players.map((rp, i) => ({ rp, s: state[i] })).filter(({ rp }) => rp.team === side);
  return (
    <section className="rp-team" aria-label={side === "T" ? tx.rv.t : tx.rv.ct}>
      <h2 className={side === "T" ? "rp-team-t" : "rp-team-ct"} style={{ color }}>{title === "T" ? tx.rv.t : tx.rv.ct}</h2>
      {rows.map(({ rp, s }) => {
        const you = rp.p === me;
        const hp = s?.hp ?? 0;
        return (
          <div key={rp.p} className={`rp-player ${you ? "you" : ""} ${hp > 0 ? "" : "dead"}`}>
            <div className="rp-player-top">
              <b>{replay.players[rp.p]?.name ?? "?"}{you ? tx.rv.you : ""}</b>
              <span>${rp.money.toLocaleString(tx.dateLocale)}</span>
            </div>
            <div className="rp-hp"><div style={{ width: `${hp}%`, background: hp > 30 ? color : "#e5484d" }} /></div>
            <div className="rp-player-bottom">
              <span>{hp > 0 ? (s?.weapon ?? "") : tx.rv.dead}{s?.bomb ? " · C4" : ""}</span>
              <span>{hp > 0 ? `${hp} HP` : ""}</span>
            </div>
          </div>
        );
      })}
    </section>
  );
}

/* ---------- data helpers ---------- */

interface PlayerState {
  x: number;
  y: number;
  yaw: number;
  hp: number;
  weapon: string | null;
  flashed: boolean;
  defusing: boolean;
  bomb: boolean;
  /** Where the player died (for the ×), if dead. */
  deadAt: [number, number] | null;
}

/** Every round player's position at tick offset t, moving smoothly between frames. */
function roundState(replay: Replay, round: ReplayRound, t: number): PlayerState[] {
  const frames = round.frames;
  if (frames.length === 0) return [];
  const f = Math.min(frames.length - 1, Math.max(0, t / replay.step));
  const i = Math.floor(f);
  const k = f - i;
  const a = frames[i];
  const b = frames[Math.min(frames.length - 1, i + 1)];
  return round.players.map((_, p) => {
    const o = p * VALUES;
    const hp = a[o + 3];
    let deadAt: [number, number] | null = null;
    if (hp <= 0) {
      // Last frame the player was alive: that's where they fell.
      for (let j = i; j >= 0; j--) {
        if (frames[j][o + 3] > 0) {
          deadAt = [frames[j][o], frames[j][o + 1]];
          break;
        }
      }
    }
    const alive = hp > 0 && b[o + 3] > 0;
    const w = a[o + 4];
    return {
      x: alive ? a[o] + (b[o] - a[o]) * k : a[o],
      y: alive ? a[o + 1] + (b[o + 1] - a[o + 1]) * k : a[o + 1],
      yaw: alive ? lerpAngle(a[o + 2], b[o + 2], k) : a[o + 2],
      hp,
      weapon: w >= 0 ? replay.weapons[w] ?? null : null,
      flashed: (a[o + 5] & FLAG_FLASHED) !== 0,
      defusing: (a[o + 5] & FLAG_DEFUSING) !== 0,
      bomb: (a[o + 5] & FLAG_BOMB) !== 0,
      deadAt,
    };
  });
}

function lerpAngle(a: number, b: number, k: number): number {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return a + d * k;
}

function clockText(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Game units → canvas pixels: the map's overview numbers, or fit everything players visited. */
function makeTransform(replay: Replay): ToPixel {
  const o = MAP_OVERVIEWS[replay.map];
  if (o) return (x, y) => [(x - o.posX) / o.scale, (o.posY - y) / o.scale];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const r of replay.rounds) {
    for (const fr of r.frames) {
      for (let i = 0; i < fr.length; i += VALUES) {
        if (fr[i + 3] <= 0) continue;
        minX = Math.min(minX, fr[i]); maxX = Math.max(maxX, fr[i]);
        minY = Math.min(minY, fr[i + 1]); maxY = Math.max(maxY, fr[i + 1]);
      }
    }
  }
  if (!isFinite(minX)) return () => [SIZE / 2, SIZE / 2];
  const scale = Math.max(maxX - minX, maxY - minY, 1) / (SIZE * 0.9);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  return (x, y) => [SIZE / 2 + (x - cx) / scale, SIZE / 2 - (y - cy) / scale];
}

/** The map's shape, drawn from every place a live player stood during the match. */
function drawWalkLayer(replay: Replay, toPx: ToPixel): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = SIZE;
  c.height = SIZE;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#2a2a2a";
  ctx.beginPath();
  for (const r of replay.rounds) {
    for (const fr of r.frames) {
      for (let i = 0; i < fr.length; i += VALUES) {
        if (fr[i + 3] <= 0) continue;
        const [x, y] = toPx(fr[i], fr[i + 1]);
        ctx.moveTo(x + 7, y);
        ctx.arc(x, y, 7, 0, Math.PI * 2);
      }
    }
  }
  ctx.fill();
  return c;
}

/* ---------- drawing ---------- */

function draw(
  ctx: CanvasRenderingContext2D, replay: Replay, round: ReplayRound, t: number, state: PlayerState[],
  toPx: ToPixel, radar: HTMLImageElement | null, walk: HTMLCanvasElement | null, me: number,
) {
  const tick = round.start + t;
  const unit = (u: number) => u / (MAP_OVERVIEWS[replay.map]?.scale ?? 5); // game units → pixels
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = "#0e0e0e";
  ctx.fillRect(0, 0, SIZE, SIZE);
  if (radar) {
    ctx.globalAlpha = 0.85;
    ctx.drawImage(radar, 0, 0, SIZE, SIZE);
    ctx.globalAlpha = 1;
  } else if (walk) {
    ctx.drawImage(walk, 0, 0);
  }

  // Grenades
  for (const n of round.nades) {
    const [x, y] = toPx(n.x, n.y);
    if (n.type === "smoke" && tick >= n.start && tick <= n.end) {
      circle(ctx, x, y, unit(144), "rgba(200,200,200,0.38)", "rgba(230,230,230,0.7)");
    } else if (n.type === "molotov" && tick >= n.start && tick <= n.end) {
      circle(ctx, x, y, unit(120), "rgba(255,90,0,0.33)", "rgba(255,120,40,0.8)");
    } else if ((n.type === "flash" || n.type === "he") && tick >= n.start && tick - n.start < replay.tickRate * 0.6) {
      const k = (tick - n.start) / (replay.tickRate * 0.6);
      const color = n.type === "flash" ? `rgba(255,255,255,${0.8 * (1 - k)})` : `rgba(255,140,40,${0.8 * (1 - k)})`;
      circle(ctx, x, y, unit(n.type === "flash" ? 90 : 160) * (0.5 + k / 2), color, null);
    }
  }

  // Bomb
  const b = round.bomb;
  if (b && tick >= b.plant) {
    const [x, y] = toPx(b.x, b.y);
    if (b.exploded && tick >= b.exploded) {
      circle(ctx, x, y, unit(500), "rgba(229,72,77,0.25)", "rgba(229,72,77,0.8)");
    }
    const defused = b.defused && tick >= b.defused;
    ctx.fillStyle = defused ? "#32d583" : "#e5484d";
    roundRect(ctx, x - 12, y - 9, 24, 18, 4);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 13px Barlow, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(defused ? "✓" : "C4", x, y + 1);
  }

  // Players: dead first so the living draw on top
  const order = state.map((_, i) => i).sort((a, c) => (state[a].hp > 0 ? 1 : 0) - (state[c].hp > 0 ? 1 : 0));
  for (const i of order) {
    const s = state[i];
    const rp = round.players[i];
    if (!s || !rp) continue;
    const color = rp.team === "T" ? T_COLOR : CT_COLOR;
    const you = rp.p === me;
    if (s.hp <= 0) {
      if (!s.deadAt) continue;
      const [x, y] = toPx(s.deadAt[0], s.deadAt[1]);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x - 8, y - 8); ctx.lineTo(x + 8, y + 8);
      ctx.moveTo(x + 8, y - 8); ctx.lineTo(x - 8, y + 8);
      ctx.stroke();
      ctx.globalAlpha = 1;
      continue;
    }
    const [x, y] = toPx(s.x, s.y);
    const rad = (s.yaw * Math.PI) / 180;
    // view direction
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(rad) * 24, y - Math.sin(rad) * 24);
    ctx.stroke();
    if (you) circle(ctx, x, y, 17, null, ACCENT, 4);
    if (s.flashed) circle(ctx, x, y, 14, "rgba(255,255,255,0.9)", null);
    circle(ctx, x, y, 10, color, "#0d0d0d", 2.5);
    if (s.bomb) circle(ctx, x + 9, y - 9, 5, "#e5484d", "#0d0d0d", 1.5);
    if (s.defusing) circle(ctx, x, y, 21, null, "#32d583", 3);
    // name
    const label = replay.players[rp.p]?.name ?? "";
    ctx.font = "600 17px Barlow, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const w = ctx.measureText(label).width + 10;
    ctx.fillStyle = you ? ACCENT : "rgba(13,13,13,0.75)";
    roundRect(ctx, x - w / 2, y + 15, w, 21, 4);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(label, x, y + 17);
  }
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string | null, stroke: string | null, width = 2) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1, r), 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
