"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import ClipActions from "@/components/ClipActions";
import DeleteClipButton from "@/components/DeleteClipButton";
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
  const router = useRouter();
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

  const kindLabel = render.kind === "FRAGMOVIE" ? "Highlite Reel" : "Clip";
  const done = render.status === "DONE" && !!render.videoUrl;

  return (
    <>
      <Link href="/clips" className="back">← My clips</Link>

      <div className="clip-layout">
        <div className="clip-main">
          {done ? (
            <div className="player">
              <video src={render.videoUrl!} poster={render.thumbnailUrl ?? undefined} controls playsInline />
            </div>
          ) : render.status === "FAILED" ? (
            <div className="rendering">
              <span className="rendering-title">This render failed</span>
              <p className="muted">{render.error ?? "Something went wrong while making the video."}</p>
              <Link href="/matches" className="btn btn-ghost">Try again from the match page</Link>
            </div>
          ) : (
            <div className="rendering">
              <span className="rendering-title">Rendering your {kindLabel.toLowerCase()}…</span>
              <div className="progress"><div style={{ width: `${render.progress}%` }} /></div>
              <span className="muted">
                {STEPS[Math.max(stepIndex, 0)]?.label ?? status.label} · {render.progress}%
              </span>
            </div>
          )}
          <div>
            <p className="eyebrow">{kindLabel}</p>
            <h1>{render.title || "Untitled"}</h1>
            <p className="muted">
              Started {timeAgo(render.createdAt)} · {render.highlightIds.length} highlight
              {render.highlightIds.length === 1 ? "" : "s"}
            </p>
          </div>
        </div>

        <aside className="clip-side">
          {done ? (
            <div className="panel">
              <h2>Download &amp; share</h2>
              <ClipActions render={render} />
            </div>
          ) : (
            <div className="panel">
              <div className="panel-head">
                <h2>Progress</h2>
                <StatusBadge {...status} />
              </div>
              <ol className="steps-progress">
                {STEPS.map((s, i) => (
                  <li key={s.status} className={i < stepIndex ? "done" : i === stepIndex ? "current" : ""}>
                    <span className="step-dot">{i < stepIndex ? "✓" : i + 1}</span>
                    {s.label}
                  </li>
                ))}
              </ol>
              <p className="panel-note">You can leave this page; the video will appear in My clips when it&apos;s done.</p>
            </div>
          )}
          <div className="panel">
            <h2>More</h2>
            <Link href="/matches" className="btn btn-ghost btn-block">Render more highlights</Link>
            <Link href="/fragmovie" className="btn btn-ghost btn-block">Make a Highlite Reel</Link>
            <DeleteClipButton render={render} onDeleted={() => router.push("/clips")} />
          </div>
        </aside>
      </div>
    </>
  );
}
