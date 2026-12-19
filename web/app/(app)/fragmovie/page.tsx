"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import HighlightCard from "@/components/HighlightCard";
import RenderOptionsForm, { DEFAULT_FRAGMOVIE_OPTIONS } from "@/components/RenderOptionsForm";
import { api, ApiError } from "@/lib/api";
import { duration } from "@/lib/format";
import { FRAGMOVIE_MAX, loadFragmovie, saveFragmovie } from "@/lib/fragmovie";
import { useI18n } from "@/lib/i18n";
import { highlightTitle } from "@/lib/i18n/highlight";
import { rememberOptions } from "@/lib/renderOptions";
import { mapLabel } from "@/lib/format";
import type { Highlight, RenderOptions } from "@/lib/types";

export default function FragmoviePage() {
  const router = useRouter();
  const { t } = useI18n();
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
  // Show only your 10 best highlights (plus any already in the timeline), like the design.
  const best = library?.slice(0, FRAGMOVIE_MAX) ?? null;
  const shownLibrary = best && [...best, ...timeline.filter((h) => !best.some((b) => b.id === h.id))];
  const total = timeline.reduce((sum, h) => sum + h.seconds, 0);

  function add(h: Highlight) {
    if (inTimeline.has(h.id) || timeline.length >= FRAGMOVIE_MAX) return;
    update([...timeline, h]);
  }

  // Drag a play onto another to move it there (the arrows still work too).
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  function dropOn(index: number) {
    if (dragFrom === null || dragFrom === index) return setDragFrom(null);
    const next = [...timeline];
    const [item] = next.splice(dragFrom, 1);
    next.splice(index, 0, item);
    setDragFrom(null);
    update(next);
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
      const job = await api.renderFragmovie(timeline.map((h) => h.id), title.trim() || t.reel.defaultTitle, options);
      rememberOptions([job.id], options);
      update([]);
      router.push(`/renders/${job.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 402) setNeedsPro(true);
      else setError((e as Error).message);
      setSubmitting(false);
    }
  }

  const canRender = timeline.length >= 2 && !submitting;
  const styleName = t.opts.styles[options.style ?? ""] ?? t.opts.styles.hype;
  const first = timeline[0] ?? null;

  return (
    <>
      <div className="frag-head">
        <div className="frag-head-left">
          <h1>{t.common.reel}</h1>
          <label className="sr-only" htmlFor="frag-title">{t.reel.titleLabel}</label>
          <input
            id="frag-title"
            className="frag-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder={t.reel.defaultTitle}
          />
        </div>
        <div className="frag-head-right">
          <button className="btn btn-lg" onClick={render} disabled={!canRender}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M7 5l12 7-12 7z" /></svg>
            {submitting ? t.common.starting : timeline.length < 2 ? t.reel.addMore : t.reel.render}
          </button>
        </div>
      </div>

      {needsPro && <div className="alert alert-warn">{t.reel.needsPro} <Link href="/pro" className="alert-link">{t.pro.goPro} →</Link></div>}
      {error && <div className="alert alert-bad">{error}</div>}

      <div className="builder">
        <section className="library" aria-label={t.reel.yours}>
          <h2>{t.reel.yours}</h2>
          <span className="muted small">{t.reel.libSub(timeline.length, FRAGMOVIE_MAX)}</span>
          {library === null && !error && <div className="spinner" />}
          {library?.length === 0 && (
            <p className="muted">
              {t.reel.none}{" "}
              <Link href="/matches">{t.common.goToMatches}</Link>
            </p>
          )}
          <div className="hl-list">
            {shownLibrary?.map((h) => {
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
                      aria-label={added ? t.reel.remove : t.reel.add}
                    >
                      {added ? "✓" : "+"}
                    </button>
                  }
                />
              );
            })}
          </div>
        </section>

        <section className="frag-center">
          <div className="frag-preview">
            {options.letterbox && options.format === "16:9" && <><span className="bars top" /><span className="bars bottom" /></>}
            <span className="frag-preview-style">{t.reel.styleName(styleName)}</span>
            <span className="hl-tile-play big" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="#fff" /></svg>
            </span>
            {first ? (
              <span className="frag-preview-tag">
                <span className="tag tag-ace">{first.label}</span>
                <span className="frag-preview-name">
                  <b>{first.playerName ?? title.trim() ?? t.reel.defaultTitle}</b>
                  <span>{mapLabel(first.mapName, t)} · {t.common.round(first.round)}</span>
                </span>
              </span>
            ) : (
              <span className="frag-preview-title">{title.trim() || t.reel.defaultTitle}</span>
            )}
            {options.killCounter && first && first.killCount >= 2 && (
              <span className="frag-preview-kills"><b>{first.killCount}</b> {t.reel.killWord(first.killCount)}</span>
            )}
          </div>

          <div className="timeline-box">
            <div className="panel-head">
              <h2>{t.reel.timeline}</h2>
              <span className="muted small">{t.reel.arrows} · {t.reel.count(timeline.length, FRAGMOVIE_MAX)} · {duration(total)}</span>
            </div>
            {timeline.length === 0 ? (
              <p className="muted">{t.reel.empty}</p>
            ) : (
              <ol className="timeline strip">
                <li className="timeline-cap" aria-hidden="true">{t.reel.intro}</li>
                {timeline.map((h, i) => (
                  <li key={h.id} className={`timeline-item${i === 0 ? " first" : ""}${dragFrom === i ? " dragging" : ""}`}
                      draggable onDragStart={(e) => { setDragFrom(i); e.dataTransfer.effectAllowed = "move"; }}
                      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); dropOn(i); }}
                      onDragEnd={() => setDragFrom(null)}>
                    <span className="timeline-thumb">
                      <span className="tag tag-ace">{h.label}</span>
                      <span className="timeline-len">{duration(h.seconds)}</span>
                    </span>
                    <span className="timeline-title" title={highlightTitle(h.title, t)}>{i + 1}. {highlightTitle(h.title, t)}</span>
                    <span className="timeline-actions">
                      <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t.reel.earlier}>‹</button>
                      <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === timeline.length - 1} aria-label={t.reel.later}>›</button>
                      <button className="icon-btn" onClick={() => update(timeline.filter((x) => x.id !== h.id))} aria-label={t.reel.removeShort}>✕</button>
                    </span>
                  </li>
                ))}
                <li className="timeline-cap" aria-hidden="true">{t.reel.outro}</li>
              </ol>
            )}
            {options.music && options.music !== "none" && (
              <div className="music-bar">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FF5A00" strokeWidth="2" aria-hidden="true">
                  <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
                </svg>
                <span>{t.opts.tracks[options.music] ?? options.music}</span>
                <span className="wave" aria-hidden="true" />
                <span>{duration(total)}</span>
              </div>
            )}
          </div>

          <div className="panel effects-card">
            <h2>{t.opts.effects}</h2>
            <RenderOptionsForm value={options} onChange={setOptions} fragmovie section="effects" />
          </div>
        </section>

        <aside className="panel" aria-label={t.reel.settings}>
          <h2>{t.reel.settings}</h2>
          <RenderOptionsForm value={options} onChange={setOptions} fragmovie section="settings" />
          <p className="panel-note">{t.reel.endNote}</p>
        </aside>
      </div>

      <div className="render-bar">
        <span className="render-bar-text">
          <b>{t.reel.count(timeline.length, FRAGMOVIE_MAX)} · {duration(total)}</b>
          <span>{options.format} · {t.opts.camerasShort[options.camera]} · {styleName}</span>
        </span>
        <button className="btn" onClick={render} disabled={!canRender}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M7 5l12 7-12 7z" /></svg>
          {submitting ? t.common.starting : t.room.renderShort}
        </button>
      </div>
    </>
  );
}
