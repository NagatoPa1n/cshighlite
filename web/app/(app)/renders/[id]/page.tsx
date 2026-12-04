"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { RENDER_FINISHED, RENDER_STATUS, timeAgo } from "@/lib/format";
import type { Render, RenderStatus } from "@/lib/types";

const STEPS: { status: RenderStatus; label: string }[] = [
  { status: "QUEUED", label: "Waiting for a render machine" },
  { status: "RECORDING", label: "Recording in CS2" },
  { status: "ENCODING", label: "Editing and encoding" },
  { status: "DONE", label: "Ready to watch" },
];

export default function RenderPage() {
  const { id } = useParams<{ id: string }>();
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
        <h3>Can&apos;t open this video</h3>
        <p className="muted">{error}</p>
        <Link href="/clips" className="btn">My clips</Link>
      </div>
    );
  }
  if (!render) return <div className="spinner" />;

  const status = RENDER_STATUS[render.status];
  const stepIndex = STEPS.findIndex((s) => s.status === render.status);

  return (
    <>
      <Link href="/clips" className="back">← My clips</Link>
      <div className="page-head">
        <div>
          <p className="eyebrow">{render.kind === "FRAGMOVIE" ? "Fragmovie" : "Clip"}</p>
          <h1>{render.title || "Untitled"}</h1>
          <p className="muted">
            Started {timeAgo(render.createdAt)} · {render.highlightIds.length} highlight
            {render.highlightIds.length === 1 ? "" : "s"}
          </p>
        </div>
        <StatusBadge {...status} />
      </div>

      {render.status === "DONE" && render.videoUrl ? (
        <div className="player">
          <video src={render.videoUrl} poster={render.thumbnailUrl ?? undefined} controls playsInline />
          <div className="player-actions">
            <a className="btn" href={render.videoUrl} target="_blank" rel="noreferrer">Download video</a>
          </div>
        </div>
      ) : render.status === "FAILED" ? (
        <div className="alert alert-bad">This render failed{render.error ? `: ${render.error}` : "."}</div>
      ) : (
        <div className="card">
          <ol className="steps-progress">
            {STEPS.map((s, i) => (
              <li key={s.status} className={i < stepIndex ? "done" : i === stepIndex ? "current" : ""}>
                <span className="step-dot">{i < stepIndex ? "✓" : i + 1}</span>
                {s.label}
              </li>
            ))}
          </ol>
          <div className="progress big"><div style={{ width: `${render.progress}%` }} /></div>
          <p className="muted small">
            {render.progress}% · You can leave this page; the video will appear in My clips when it&apos;s done.
          </p>
        </div>
      )}
    </>
  );
}
