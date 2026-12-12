"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import ClipActions from "@/components/ClipActions";
import DeleteClipButton from "@/components/DeleteClipButton";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { RENDER_FINISHED, renderStatus, timeAgo } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Render } from "@/lib/types";

export default function ClipsPage() {
  const { t } = useI18n();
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
          <h1>{t.common.myClips}</h1>
          <p className="muted">{t.clips.sub}</p>
        </div>
        <Link href="/fragmovie" className="btn btn-sm">{t.clips.build}</Link>
      </div>

      {error && <div className="alert alert-bad">{error}</div>}

      {active.length > 0 && (
        <section className="section">
          <h2>{t.clips.inProgress}</h2>
          <div className="render-list">
            {active.map((r) => (
              <Link key={r.id} href={`/renders/${r.id}`} className="render-row">
                <span className="render-kind">{r.kind === "FRAGMOVIE" ? t.common.reel : t.common.clip}</span>
                <span className="render-title">{r.title || t.common.untitled}</span>
                <span className="muted small">{timeAgo(r.createdAt, t)}</span>
                <span className="progress mini"><span style={{ width: `${r.progress}%` }} /></span>
                <StatusBadge {...renderStatus(r.status, t)} />
              </Link>
            ))}
          </div>
        </section>
      )}

      {clips === null && !error && <div className="spinner" />}
      {clips?.length === 0 && active.length === 0 && failed.length === 0 && (
        <div className="empty">
          <h3>{t.clips.none}</h3>
          <p className="muted">{t.clips.noneText}</p>
          <Link href="/matches" className="btn">{t.common.goToMatches}</Link>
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
                  <span className="clip-kind">{c.kind === "FRAGMOVIE" ? t.common.reel : t.common.clip}</span>
                </span>
                <span className="clip-card-body">
                  <span className="clip-title">{c.title || t.common.untitled}</span>
                  <span className="muted small">{timeAgo(c.createdAt, t)}</span>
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
          <h2>{t.clips.failed}</h2>
          <p className="muted small">{t.clips.failedText}</p>
          <div className="render-list">
            {failed.map((r) => (
              <div key={r.id} className="render-row-wrap">
                <Link href={`/renders/${r.id}`} className="render-row" title={r.error ?? undefined}>
                  <span className="render-kind">{r.kind === "FRAGMOVIE" ? t.common.reel : t.common.clip}</span>
                  <span className="render-title">{r.title || t.common.untitled}</span>
                  <span className="muted small">{timeAgo(r.createdAt, t)}</span>
                  <StatusBadge {...renderStatus(r.status, t)} />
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
