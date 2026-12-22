"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";

const SPEEDS = [1, 0.5, 0.25];
const HIDE_AFTER = 2200;

type IOSVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * CSHighlite's video player: one floating glass bar with play, time, a seek bar with a mark for each kill,
 * slow motion, sound and full screen. kills: seconds into the video (empty for older videos).
 */
export default function VideoPlayer({ src, poster, kills = [] }: { src: string; poster?: string; kills?: number[] }) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const seek = useRef<HTMLInputElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [idle, setIdle] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [speed, setSpeed] = useState(1);
  const [length, setLength] = useState(0);
  const [tall, setTall] = useState(false);
  const [full, setFull] = useState(false);

  /** Time and bar are written straight to the page: 60 times a second is too often for React. */
  function paint() {
    const v = video.current;
    if (!v || !seek.current || !time.current) return;
    const total = Number.isFinite(v.duration) ? v.duration : 0;
    seek.current.value = String(v.currentTime);
    seek.current.setAttribute("aria-valuetext", clock(v.currentTime));
    seek.current.parentElement?.style.setProperty("--at", `${total ? (v.currentTime / total) * 100 : 0}%`);
    time.current.textContent = `${clock(v.currentTime)} / ${clock(total)}`;
  }

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const loop = () => {
      paint();
      frame = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  // The page may have loaded the video's length before React was listening.
  useEffect(() => {
    if ((video.current?.readyState ?? 0) >= 1) onMeta();
    const onFull = () => setFull(document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", onFull);
    return () => {
      document.removeEventListener("fullscreenchange", onFull);
      clearTimeout(hide.current);
    };
  }, []);

  function onMeta() {
    const v = video.current;
    if (!v) return;
    setLength(Number.isFinite(v.duration) ? v.duration : 0);
    setTall(v.videoHeight > v.videoWidth);
    paint();
  }

  /** Shows the bar, and hides it again after a moment (CSS only hides it while the video plays). */
  function wake() {
    setIdle(false);
    clearTimeout(hide.current);
    hide.current = setTimeout(() => {
      if (!box.current?.querySelector(".vp-bar :focus-visible")) setIdle(true);
    }, HIDE_AFTER);
  }

  function toggle() {
    const v = video.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
    wake();
  }

  function jump(to: number) {
    const v = video.current;
    if (!v || !Number.isFinite(v.duration)) return;
    v.currentTime = Math.min(v.duration, Math.max(0, to));
    paint();
    wake();
  }

  function changeVolume(value: number) {
    const v = video.current;
    if (!v) return;
    v.volume = value;
    v.muted = value === 0;
  }

  function toggleSound() {
    const v = video.current;
    if (!v) return;
    v.muted = !v.muted;
    if (!v.muted && v.volume === 0) v.volume = 1;
  }

  function nextSpeed() {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    if (video.current) video.current.playbackRate = next;
    setSpeed(next);
  }

  function toggleFull() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (box.current?.requestFullscreen) box.current.requestFullscreen().catch(() => {});
    else (video.current as IOSVideo | null)?.webkitEnterFullscreen?.(); // iPhone: only Apple's own full screen
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement;
    const at = video.current?.currentTime ?? 0;
    if (e.key === " " && target.tagName !== "BUTTON") toggle();
    else if (e.key === "ArrowLeft" && !target.classList.contains("vp-volume")) jump(at - 5);
    else if (e.key === "ArrowRight" && !target.classList.contains("vp-volume")) jump(at + 5);
    else if (e.code === "KeyM") toggleSound();
    else if (e.code === "KeyF") toggleFull();
    else return;
    e.preventDefault();
  }

  const silent = muted || volume === 0;
  return (
    <div
      ref={box}
      className={`vp${playing ? " playing" : ""}${idle ? " idle" : ""}${tall ? " tall" : ""}`}
      role="group" aria-label={t.player.label} tabIndex={-1}
      onKeyDown={onKey} onPointerMove={wake} onFocus={wake}
    >
      <video
        ref={video} src={src} poster={poster} preload="metadata" playsInline
        onPointerUp={(e) => {
          if (e.button !== 0) return;
          // A finger first brings the hidden bar back; the next tap pauses.
          if (e.pointerType !== "mouse" && playing && idle) wake();
          else toggle();
        }}
        onLoadedMetadata={onMeta} onDurationChange={onMeta} onSeeked={paint}
        onPlay={() => setPlaying(true)}
        onPause={() => { setPlaying(false); setWaiting(false); paint(); }}
        onWaiting={() => setWaiting(true)} onPlaying={() => setWaiting(false)} onCanPlay={() => setWaiting(false)}
        onVolumeChange={(e) => { setMuted(e.currentTarget.muted); setVolume(e.currentTarget.volume); }}
      />
      {waiting && playing && <span className="spinner vp-wait" aria-hidden="true" />}
      {!playing && (
        <button type="button" className="vp-big" onClick={() => { toggle(); box.current?.focus({ preventScroll: true }); /* this button goes away: keep the keyboard shortcuts */ }} aria-label={t.player.play}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4.5l12 7.500-12 7.500z" /></svg>
        </button>
      )}
      <div className="vp-bar">
        <button type="button" onClick={toggle} aria-label={playing ? t.player.pause : t.player.play}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={playing ? "M6 5h4v14H6zM14 5h4v14h-4z" : "M7 4.5l13 7.5-13 7.500z"} /></svg>
        </button>
        <span className="vp-time" ref={time}>0:00 / {clock(length)}</span>
        <span className="vp-seek">
          <span className="vp-track" aria-hidden="true">
            <b />
            {length > 0 && kills.filter((k) => k <= length).map((k, i) => <i key={i} style={{ left: `${(k / length) * 100}%` }} />)}
          </span>
          <input ref={seek} type="range" min={0} max={length || 1} step={0.05} defaultValue={0} aria-label={t.player.seek}
                 onChange={(e) => jump(Number(e.target.value))} />
        </span>
        <button type="button" className="vp-speed" onClick={nextSpeed} aria-label={`${t.player.speed}: ${speed}x`}>{speed}x</button>
        <span className="vp-sound">
          <button type="button" onClick={toggleSound} aria-label={silent ? t.player.unmute : t.player.mute}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9v6h4l5 4V5L8 9z" />
              <path d={silent ? "M16.5 9.500l5 5M21.500 9.500l-5 5" : "M16 8.500a5 5 0 010 7M18.500 6a8.500 8.500 0 010 12"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
          <input type="range" className="vp-volume" min={0} max={1} step={0.05} value={silent ? 0 : volume} aria-label={t.player.volume}
                 onChange={(e) => changeVolume(Number(e.target.value))} />
        </span>
        <button type="button" onClick={toggleFull} aria-label={full ? t.player.exitFull : t.player.full}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={full ? "M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5" : "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"} />
          </svg>
        </button>
      </div>
    </div>
  );
}
