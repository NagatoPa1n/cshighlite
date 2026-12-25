"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import ClipActions from "@/components/ClipActions";
import ProgressBar from "@/components/ProgressBar";
import DeleteClipButton from "@/components/DeleteClipButton";
import StatusBadge from "@/components/StatusBadge";
import VideoPlayer from "@/components/VideoPlayer";
import { api } from "@/lib/api";
import { RENDER_FINISHED, renderStatus, timeAgo } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { rememberedOptions } from "@/lib/renderOptions";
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
  // Made again only when the job finishes, not on every progress update; after a lost connection the browser reconnects by itself.
  useEffect(() => {
    if (!loaded || finished) return;
    const events = new EventSource(`/api/renders/${id}/events`);
    events.addEventListener("progress", (ev) => {
      const data = JSON.parse((ev as MessageEvent).data) as { status: RenderStatus; progress: number; error: string | null };
      if (data.status === "DONE") load(); // fetch the video URL
      else setRender((r) => (r ? { ...r, status: data.status, progress: data.progress, error: data.error } : r));
    });
    const poll = setInterval(load, 5000);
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

  // "waited too long" is the render worker's, "expired" the storage's; storage answers in XML are not for players.
  const failedText = (e: string | null) =>
    e && /waited too long|request has expired/i.test(e) ? t.render.waitedText : !e || e.includes("<") ? t.render.failedText : e;
  const status = renderStatus(render.status, t);
  const stepIndex = STEPS.findIndex((s) => s === render.status);

  const kindLabel = render.kind === "FRAGMOVIE" ? t.common.reel : t.common.clip;
  const done = render.status === "DONE" && !!render.videoUrl;

  // The settings this browser used to make the video (Camera, Look, ...), when it remembers them.
  const o = rememberedOptions(render.id);
  const details: [string, string][] = o
    ? [
        [t.opts.camera, t.opts.cameras[o.camera] ?? o.camera],
        [t.opts.look, t.opts.styles[o.style ?? ""] ?? t.opts.styles.custom],
        [t.opts.format, `${o.format} · ${t.opts.qualitiesShort[o.quality]} · ${o.fps} fps`],
        [t.opts.subtitles, t.opts.subs[o.subtitles ?? "off"]],
        [t.opts.slowMotion, t.opts.slow[o.slowMotion]],
        [t.render.availableUntil, t.common.soon],
      ]
    : [];

  return (
    <>
      <Link href="/clips" className="back">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        {t.common.myClips}
      </Link>

      <div className="clip-layout">
        <div className="clip-main">
          {done ? (
            <div className="player">
              <span className="clip-kind player-kind">{kindLabel}</span>
              <VideoPlayer src={render.videoUrl!} poster={render.thumbnailUrl ?? undefined} />
            </div>
          ) : render.status === "FAILED" ? (
            <div className="rendering">
              <span className="rendering-title">{t.render.failed}</span>
              <p className="muted">{failedText(render.error)}</p>
              <Link href="/matches" className="btn btn-ghost">{t.render.tryAgain}</Link>
            </div>
          ) : (
            <div className="rendering">
              <span className="rendering-title">{render.kind === "FRAGMOVIE" ? t.render.renderingReel : t.render.renderingClip}</span>
              <ProgressBar value={render.progress} label={t.render.progress} />
              <span className="muted">
                {stepIndex >= 0 ? t.render.steps[STEPS[stepIndex]] : status.label} · {render.progress}%
              </span>
            </div>
          )}
          <div className="clip-head">
            <p className="clip-head-tags">
              <span className="tag tag-ace">{kindLabel}</span>
              <StatusBadge {...status} />
            </p>
            <h1>{render.title || t.common.untitled}</h1>
            <p className="muted">
              {t.render.started(timeAgo(render.createdAt, t), render.highlightIds.length)}
            </p>
          </div>
        </div>

        <aside className="clip-side">
          {done ? (
            <div className="panel">
              <h2 className="sr-only">{t.render.downloadShare}</h2>
              <ClipActions render={render} />
              <DeleteClipButton render={render} onDeleted={() => router.push("/clips")} />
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
          {details.length > 0 && (
            <div className="panel details-card">
              <dl className="details">
                {details.map(([k, v]) => (
                  <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
                ))}
              </dl>
            </div>
          )}
          {!done && <DeleteClipButton render={render} onDeleted={() => router.push("/clips")} />}
        </aside>
      </div>
    </>
  );
}
