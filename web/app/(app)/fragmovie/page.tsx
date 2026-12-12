"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import HighlightCard from "@/components/HighlightCard";
import RenderOptionsForm, { DEFAULT_FRAGMOVIE_OPTIONS } from "@/components/RenderOptionsForm";
import { api, ApiError } from "@/lib/api";
import { duration } from "@/lib/format";
import { FRAGMOVIE_MAX, loadFragmovie, saveFragmovie } from "@/lib/fragmovie";
import type { Highlight, RenderOptions } from "@/lib/types";

export default function FragmoviePage() {
  const router = useRouter();
  const [library, setLibrary] = useState<Highlight[] | null>(null);
  const [timeline, setTimeline] = useState<Highlight[]>([]);
  const [title, setTitle] = useState("");
  const [options, setOptions] = useState<RenderOptions>(DEFAULT_FRAGMOVIE_OPTIONS);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsPro, setNeedsPro] = useState(false);

  useEffect(() => {
    setTimeline(loadFragmovie());
    api.bestHighlights().then(setLibrary).catch((e) => setError(e.message));
  }, []);

  function update(next: Highlight[]) {
    setTimeline(next);
    saveFragmovie(next);
  }

  const inTimeline = new Set(timeline.map((h) => h.id));
  const total = timeline.reduce((sum, h) => sum + h.seconds, 0);

  function add(h: Highlight) {
    if (inTimeline.has(h.id) || timeline.length >= FRAGMOVIE_MAX) return;
    update([...timeline, h]);
  }

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= timeline.length) return;
    const next = [...timeline];
    [next[index], next[target]] = [next[target], next[index]];
    update(next);
  }

  async function render() {
    setSubmitting(true);
    setError(null);
    setNeedsPro(false);
    try {
      const job = await api.renderFragmovie(timeline.map((h) => h.id), title.trim() || "My Highlite Reel", options);
      update([]);
      router.push(`/renders/${job.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 402) setNeedsPro(true);
      else setError((e as Error).message);
      setSubmitting(false);
    }
  }

  const canRender = timeline.length >= 2 && !submitting;
  const styleName = ({ cinematic: "Cinematic", clean: "Clean", custom: "Custom" } as Record<string, string>)[options.style ?? ""] ?? "Hype";

  return (
    <>
      <div className="frag-head">
        <div className="frag-head-left">
          <h1>Highlite Reel</h1>
          <label className="sr-only" htmlFor="frag-title">Highlite Reel title</label>
          <input
            id="frag-title"
            className="frag-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder="My Highlite Reel"
          />
        </div>
        <div className="frag-head-right">
          <span className="muted small">
            {timeline.length}/{FRAGMOVIE_MAX} clips · {duration(total)}
          </span>
          <button className="btn" onClick={render} disabled={!canRender}>
            {submitting ? "Starting…" : timeline.length < 2 ? "Add 2+ highlights" : "Render Highlite Reel"}
          </button>
        </div>
      </div>

      {needsPro && <div className="alert alert-warn">Highlite Reels are a Pro feature. Single clips are still free from any match page.</div>}
      {error && <div className="alert alert-bad">{error}</div>}

      <div className="builder">
        <section className="library" aria-label="Your highlights">
          <h2>Your highlights</h2>
          <span className="muted small">From all your matches, best first</span>
          {library === null && !error && <div className="spinner" />}
          {library?.length === 0 && (
            <p className="muted">
              No highlights yet. They appear here once your matches are processed.{" "}
              <Link href="/matches">Go to matches</Link>
            </p>
          )}
          <div className="hl-list">
            {library?.map((h) => {
              const added = inTimeline.has(h.id);
              return (
                <HighlightCard
                  key={h.id}
                  highlight={h}
                  showMap
                  actions={
                    <button
                      className={added ? "add-btn added" : "add-btn"}
                      onClick={() => (added ? update(timeline.filter((x) => x.id !== h.id)) : add(h))}
                      disabled={!added && timeline.length >= FRAGMOVIE_MAX}
                      aria-label={added ? "Remove from timeline" : "Add to timeline"}
                    >
                      {added ? "−" : "+"}
                    </button>
                  }
                />
              );
            })}
          </div>
        </section>

        <section className="frag-center">
          <div className="frag-preview">
            <span className="frag-preview-title">{title.trim() || "My Highlite Reel"}</span>
            <span className="frag-preview-style">{styleName} style</span>
            <span className="hl-tile-play" style={{ width: 76, height: 76 }} aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="#fff" /></svg>
            </span>
            <span className="frag-preview-note">The video is made when you press Render</span>
          </div>

          <div className="timeline-box">
            <div className="panel-head">
              <h2>Timeline</h2>
              <span className="muted small">Use the arrows to change the order</span>
            </div>
            {timeline.length === 0 ? (
              <p className="muted">Add highlights with + on the left, or select them on a match page.</p>
            ) : (
              <ol className="timeline">
                <li className="timeline-cap" aria-hidden="true">Intro</li>
                {timeline.map((h, i) => (
                  <li
                    key={h.id}
                    className={h.type === "ACE" ? "timeline-item ace" : "timeline-item"}
                    style={{ flex: `${Math.max(h.seconds, 1)} 0 ${Math.max(110, h.seconds * 6)}px` }}
                  >
                    <span className="timeline-top">
                      <span className="tag">{h.label}</span>
                      <span className="timeline-len">{duration(h.seconds)}</span>
                    </span>
                    <span className="timeline-title" title={h.title}>{h.title}</span>
                    <span className="timeline-actions">
                      <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move earlier">‹</button>
                      <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === timeline.length - 1} aria-label="Move later">›</button>
                      <button className="icon-btn" onClick={() => update(timeline.filter((x) => x.id !== h.id))} aria-label="Remove">✕</button>
                    </span>
                  </li>
                ))}
                <li className="timeline-cap" aria-hidden="true">Outro</li>
              </ol>
            )}
            {options.music && options.music !== "none" && (
              <div className="music-bar">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FF5A00" strokeWidth="2" aria-hidden="true">
                  <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
                </svg>
                Music: {options.music.replace("track-", "Track ")}
              </div>
            )}
          </div>
        </section>

        <aside className="panel" aria-label="Style">
          <h2>Style</h2>
          <RenderOptionsForm value={options} onChange={setOptions} fragmovie />
          <p className="panel-note">Ends with your FACEIT level and the CSHighlite end screen.</p>
        </aside>
      </div>
    </>
  );
}
