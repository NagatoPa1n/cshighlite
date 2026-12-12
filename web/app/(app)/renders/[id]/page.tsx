"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import ClipActions from "@/components/ClipActions";
import DeleteClipButton from "@/components/DeleteClipButton";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { RENDER_FINISHED, renderStatus, timeAgo } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Render, RenderStatus } from "@/lib/types";

const STEPS = ["QUEUED", "RECORDING", "ENCODING", "DONE"] as const;

export default function RenderPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t } = useI18n();
  const [render, setRender] = useState<Render | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRender(await api.render(id));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const loaded = render !== null;
  const finished = render ? RENDER_FINISHED.has(render.status) : false;

  // Live progress from the backend, with a slow poll as a fallback.
  // Reconnects only when the job finishes, not on every progress update.
  useEffect(() => {
    if (!loaded || finished) return;
    const events = new EventSource(`/api/renders/${id}/events`);
    events.addEventListener("progress", (ev) => {
      const data = JSON.parse((ev as MessageEvent).data) as { status: RenderStatus; progress: number; error: string | null };
      if (data.status === "DONE") load(); // fetch the video URL
      else setRender((r) => (r ? { ...r, status: data.status, progress: data.progress, error: data.error } : r));
    });
    events.onerror = () => events.close();
    const poll = setInterval(load, 10000);
    return () => {
      events.close();
      clearInterval(poll);
    };
  }, [id, loaded, finished, load]);

  if (error && !render) {
    return (
      <div className="empty">
        <h3>{t.render.cantOpen}</h3>
        <p className="muted">{error}</p>
        <Link href="/clips" className="btn">{t.common.myClips}</Link>
      </div>
    );
  }
  if (!render) return <div className="spinner" />;

  const status = renderStatus(render.status, t);
  const stepIndex = STEPS.findIndex((s) => s === render.status);

  const kindLabel = render.kind === "FRAGMOVIE" ? t.common.reel : t.common.clip;
  const done = render.status === "DONE" && !!render.videoUrl;

  return (
    <>
      <Link href="/clips" className="back">← {t.common.myClips}</Link>

      <div className="clip-layout">
        <div className="clip-main">
          {done ? (
            <div className="player">
              <video src={render.videoUrl!} poster={render.thumbnailUrl ?? undefined} controls playsInline />
            </div>
          ) : render.status === "FAILED" ? (
            <div className="rendering">
              <span className="rendering-title">{t.render.failed}</span>
              <p className="muted">{render.error ?? t.render.failedText}</p>
              <Link href="/matches" className="btn btn-ghost">{t.render.tryAgain}</Link>
            </div>
          ) : (
            <div className="rendering">
              <span className="rendering-title">{render.kind === "FRAGMOVIE" ? t.render.renderingReel : t.render.renderingClip}</span>
              <div className="progress"><div style={{ width: `${render.progress}%` }} /></div>
              <span className="muted">
                {stepIndex >= 0 ? t.render.steps[STEPS[stepIndex]] : status.label} · {render.progress}%
              </span>
            </div>
          )}
          <div>
            <p className="eyebrow">{kindLabel}</p>
            <h1>{render.title || t.common.untitled}</h1>
            <p className="muted">
              {t.render.started(timeAgo(render.createdAt, t), render.highlightIds.length)}
            </p>
          </div>
        </div>

        <aside className="clip-side">
          {done ? (
            <div className="panel">
              <h2>{t.render.downloadShare}</h2>
              <ClipActions render={render} />
            </div>
          ) : (
            <div className="panel">
              <div className="panel-head">
                <h2>{t.render.progress}</h2>
                <StatusBadge {...status} />
              </div>
              <ol className="steps-progress">
                {STEPS.map((s, i) => (
                  <li key={s} className={i < stepIndex ? "done" : i === stepIndex ? "current" : ""}>
                    <span className="step-dot">{i < stepIndex ? "✓" : i + 1}</span>
                    {t.render.steps[s]}
                  </li>
                ))}
              </ol>
              <p className="panel-note">{t.render.leave}</p>
            </div>
          )}
          <div className="panel">
            <h2>{t.render.more}</h2>
            <Link href="/matches" className="btn btn-ghost btn-block">{t.render.renderMore}</Link>
            <Link href="/fragmovie" className="btn btn-ghost btn-block">{t.render.makeReel}</Link>
            <DeleteClipButton render={render} onDeleted={() => router.push("/clips")} />
          </div>
        </aside>
      </div>
    </>
  );
}
