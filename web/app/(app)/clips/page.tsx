"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import ClipActions from "@/components/ClipActions";
import DeleteClipButton from "@/components/DeleteClipButton";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { RENDER_FINISHED, RENDER_STATUS, timeAgo } from "@/lib/format";
import type { Render } from "@/lib/types";

export default function ClipsPage() {
  const [clips, setClips] = useState<Render[] | null>(null);
  const [active, setActive] = useState<Render[]>([]);
  const [failed, setFailed] = useState<Render[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = () =>
      Promise.all([api.clips(), api.renders()])
        .then(([done, all]) => {
          setClips(done);
          setActive(all.filter((r) => !RENDER_FINISHED.has(r.status)));
          setFailed(all.filter((r) => r.status === "FAILED"));
        })
        .catch((e) => setError(e.message));
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, []);

  function removeFromList(id: string) {
    setClips((list) => list?.filter((r) => r.id !== id) ?? null);
    setFailed((list) => list.filter((r) => r.id !== id));
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>My clips</h1>
          <p className="muted">Your finished videos, newest first.</p>
        </div>
        <Link href="/fragmovie" className="btn btn-sm">Build a Highlite Reel</Link>
      </div>

      {error && <div className="alert alert-bad">{error}</div>}

      {active.length > 0 && (
        <section className="section">
          <h2>In progress</h2>
          <div className="render-list">
            {active.map((r) => (
              <Link key={r.id} href={`/renders/${r.id}`} className="render-row">
                <span className="render-kind">{r.kind === "FRAGMOVIE" ? "Highlite Reel" : "Clip"}</span>
                <span className="render-title">{r.title || "Untitled"}</span>
                <span className="muted small">{timeAgo(r.createdAt)}</span>
                <span className="progress mini"><span style={{ width: `${r.progress}%` }} /></span>
                <StatusBadge {...RENDER_STATUS[r.status]} />
              </Link>
            ))}
          </div>
        </section>
      )}

      {clips === null && !error && <div className="spinner" />}
      {clips?.length === 0 && active.length === 0 && failed.length === 0 && (
        <div className="empty">
          <h3>No videos yet</h3>
          <p className="muted">Open a match, pick your highlights and press Render.</p>
          <Link href="/matches" className="btn">Go to matches</Link>
        </div>
      )}

      {clips && clips.length > 0 && (
        <div className="clip-grid">
          {clips.map((c) => (
            <div key={c.id} className="clip-card">
              <div className="clip-card-corner">
                <DeleteClipButton render={c} icon onDeleted={() => removeFromList(c.id)} />
              </div>
              <Link href={`/renders/${c.id}`} className="clip-card-link">
                <span className="clip-thumb">
                  {c.thumbnailUrl ? (
                    <img src={c.thumbnailUrl} alt="" />
                  ) : (
                    <span className="play" aria-hidden="true">
                      <svg width="14" height="14" viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="#fff" /></svg>
                    </span>
                  )}
                  <span className="clip-kind">{c.kind === "FRAGMOVIE" ? "Highlite Reel" : "Clip"}</span>
                </span>
                <span className="clip-card-body">
                  <span className="clip-title">{c.title || "Untitled"}</span>
                  <span className="muted small">{timeAgo(c.createdAt)}</span>
                </span>
              </Link>
              <div className="clip-card-actions">
                <ClipActions render={c} compact />
              </div>
            </div>
          ))}
        </div>
      )}

      {failed.length > 0 && (
        <section className="section failed-section">
          <h2>Failed</h2>
          <p className="muted small">These didn&apos;t finish. Render the highlights again from their match page.</p>
          <div className="render-list">
            {failed.map((r) => (
              <div key={r.id} className="render-row-wrap">
                <Link href={`/renders/${r.id}`} className="render-row" title={r.error ?? undefined}>
                  <span className="render-kind">{r.kind === "FRAGMOVIE" ? "Highlite Reel" : "Clip"}</span>
                  <span className="render-title">{r.title || "Untitled"}</span>
                  <span className="muted small">{timeAgo(r.createdAt)}</span>
                  <StatusBadge {...RENDER_STATUS[r.status]} />
                </Link>
                <DeleteClipButton render={r} icon onDeleted={() => removeFromList(r.id)} />
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
