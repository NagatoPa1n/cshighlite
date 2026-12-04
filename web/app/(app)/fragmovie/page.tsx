"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import HighlightCard from "@/components/HighlightCard";
import RenderOptionsForm, { DEFAULT_FRAGMOVIE_OPTIONS } from "@/components/RenderOptionsForm";
import { api, ApiError } from "@/lib/api";
import { duration, HIGHLIGHT_TONE } from "@/lib/format";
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
      const job = await api.renderFragmovie(timeline.map((h) => h.id), title.trim() || "My fragmovie", options);
      update([]);
      router.push(`/renders/${job.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 402) setNeedsPro(true);
      else setError((e as Error).message);
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Fragmovie builder</h1>
          <p className="muted">Pick 2–{FRAGMOVIE_MAX} highlights, put them in order, and render one video.</p>
        </div>
      </div>

      {needsPro && <div className="alert alert-warn">Fragmovies are a Pro feature. Single clips are still free from any match page.</div>}
      {error && <div className="alert alert-bad">{error}</div>}

      <div className="builder">
        <section className="panel">
          <div className="panel-head">
            <h2>Your best highlights</h2>
            <span className="muted small">{library?.length ?? 0}</span>
          </div>
          {library === null && !error && <div className="spinner" />}
          {library?.length === 0 && (
            <p className="muted">
              No highlights yet. They appear here once your matches are processed.{" "}
              <Link href="/matches">Go to matches</Link>
            </p>
          )}
          <div className="hl-list">
            {library?.map((h) => (
              <HighlightCard
                key={h.id}
                highlight={h}
                showMap
                actions={
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={() => add(h)}
                    disabled={inTimeline.has(h.id) || timeline.length >= FRAGMOVIE_MAX}
                  >
                    {inTimeline.has(h.id) ? "Added" : "Add"}
                  </button>
                }
              />
            ))}
          </div>
        </section>

        <section className="panel timeline-panel">
          <div className="panel-head">
            <h2>Timeline</h2>
            <span className="muted small">
              {timeline.length}/{FRAGMOVIE_MAX} · {duration(total)}
            </span>
          </div>

          {timeline.length === 0 ? (
            <p className="muted">Add highlights from the list, or select them on a match page.</p>
          ) : (
            <ol className="timeline">
              {timeline.map((h, i) => (
                <li key={h.id} className="timeline-item">
                  <span className="timeline-n">{i + 1}</span>
                  <span className={`tag tag-${HIGHLIGHT_TONE[h.type]}`}>{h.label}</span>
                  <span className="timeline-title">{h.title}</span>
                  <span className="timeline-actions">
                    <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">↑</button>
                    <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === timeline.length - 1} aria-label="Move down">↓</button>
                    <button className="icon-btn" onClick={() => update(timeline.filter((x) => x.id !== h.id))} aria-label="Remove">✕</button>
                  </span>
                </li>
              ))}
            </ol>
          )}

          <label className="field">
            <span className="field-label">Title</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="My fragmovie" />
          </label>
          <RenderOptionsForm value={options} onChange={setOptions} fragmovie />

          <button className="btn btn-lg btn-block" onClick={render} disabled={timeline.length < 2 || submitting}>
            {submitting ? "Starting…" : timeline.length < 2 ? "Add at least 2 highlights" : "Render fragmovie"}
          </button>
        </section>
      </div>
    </>
  );
}
