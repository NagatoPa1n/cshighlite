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
  const [kind, setKind] = useState<"all" | "CLIP" | "FRAGMOVIE">("all");
  const shown = clips?.filter((c) => kind === "all" || c.kind === kind) ?? null;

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
          <p className="muted page-sub">{t.clips.sub}</p>
        </div>
        <div className="head-actions">
          <Link href="/fragmovie" className="btn btn-ghost" aria-label={t.clips.build}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="2" y="4" width="20" height="16" rx="2" /><path d="M2 9h20M7 4v5M12 4v5M17 4v5" />
            </svg>
            <span className="btn-text">{t.clips.build}</span>
          </Link>
        </div>
      </div>

      <div className="chips clip-filters" role="group" aria-label={t.clips.filterLabel}>
        {(["all", "CLIP", "FRAGMOVIE"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} className={kind === k ? "chip on" : "chip"} onClick={() => setKind(k)}>
            {k === "all" ? t.matches.filterAll : k === "CLIP" ? t.clips.filterClips : t.clips.filterReels}
          </button>
        ))}
        <button type="button" className="chip soon" disabled title={t.common.soon}>
          {t.clips.filterCuts} <span className="soon-badge">{t.common.soon}</span>
        </button>
      </div>

      {error && <div className="alert alert-bad">{error}</div>}

      {active.length > 0 && (
        <section className="section">
          <h2 className="list-title">{t.clips.inProgress}</h2>
          <div className="render-list">
            {active.map((r) => (
              <Link key={r.id} href={`/renders/${r.id}`} className="rendering-card">
                <span className="clip-thumb small">
                  {r.thumbnailUrl && <img src={r.thumbnailUrl} alt="" />}
                  <span className="clip-kind">{r.kind === "FRAGMOVIE" ? t.common.reel : t.common.clip}</span>
                  <span className="play" aria-hidden="true">
                    <svg width="10" height="10" viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="#fff" /></svg>
                  </span>
                </span>
                <span className="rendering-main">
                  <span className="rendering-top">
                    <b>{r.title || t.common.untitled}</b>
                    <span className="rendering-pct">{r.progress}%</span>
                  </span>
                  <span className="bullet-bar" role="progressbar" aria-label={t.clips.progressLabel}
                        aria-valuenow={r.progress} aria-valuemin={0} aria-valuemax={100}>
                    <span className="bullet-casing" aria-hidden="true" />
                    <span className="bullet-track"><span style={{ width: `${r.progress}%` }} /></span>
                  </span>
                  <span className="rendering-status">
                    {renderStatus(r.status, t).label} · {timeAgo(r.createdAt, t)}
                  </span>
                </span>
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

      {shown && shown.length > 0 && (
        <>
        <h2 className="list-title">{t.clips.ready}</h2>
        <div className="clip-grid">
          {shown.map((c) => (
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
                  {c.thumbnailUrl && (
                    <span className="play over" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="#fff" /></svg>
                    </span>
                  )}
                  <span className="clip-kind">{c.kind === "FRAGMOVIE" ? t.common.reel : t.common.clip}</span>
                </span>
                <span className="clip-card-body">
                  <span className="clip-title">{c.title || t.common.untitled}</span>
                  <span className="muted small">{timeAgo(c.createdAt, t)} · {c.kind === "FRAGMOVIE" ? t.common.reel : t.common.clip}</span>
                </span>
              </Link>
              <div className="clip-card-actions">
                <ClipActions render={c} compact />
              </div>
            </div>
          ))}
        </div>
        </>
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
