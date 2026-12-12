"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import HighlightCard from "@/components/HighlightCard";
import RenderOptionsForm, { DEFAULT_CLIP_STYLE_OPTIONS } from "@/components/RenderOptionsForm";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { friendlyMatchError, isDownloadsApiBlocked, MATCH_IN_PROGRESS, MATCH_STATUS, mapLabel, timeAgo } from "@/lib/format";
import { addToFragmovie } from "@/lib/fragmovie";
import type { Highlight, Match, RenderOptions } from "@/lib/types";

export default function MatchRoomPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [match, setMatch] = useState<Match | null>(null);
  const [highlights, setHighlights] = useState<Highlight[] | null>(null);
  const [mine, setMine] = useState(true);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [options, setOptions] = useState<RenderOptions>(DEFAULT_CLIP_STYLE_OPTIONS);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadMatch = useCallback(async () => {
    try {
      setMatch(await api.match(id));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    loadMatch();
  }, [loadMatch]);

  // Keep checking while the demo is still being processed.
  const inProgress = match ? MATCH_IN_PROGRESS.has(match.status) : false;
  useEffect(() => {
    if (!inProgress) return;
    const t = setInterval(loadMatch, 4000);
    return () => clearInterval(t);
  }, [inProgress, loadMatch]);

  const ready = match?.status === "READY";
  useEffect(() => {
    if (!ready) return;
    setHighlights(null);
    setSelected(new Set());
    api.matchHighlights(id, mine).then(setHighlights).catch((e) => setError(e.message));
  }, [id, mine, ready]);

  function toggle(hid: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(hid)) next.delete(hid);
      else next.add(hid);
      return next;
    });
  }

  const chosen = highlights?.filter((h) => selected.has(h.id)) ?? [];

  async function renderClips() {
    setSubmitting(true);
    setError(null);
    try {
      const jobs = await api.renderClips(chosen.map((h) => h.id), options);
      router.push(jobs.length === 1 ? `/renders/${jobs[0].id}` : "/clips");
    } catch (e) {
      setError((e as Error).message);
      setSubmitting(false);
    }
  }

  function toFragmovie() {
    const added = addToFragmovie(chosen);
    setNotice(
      added === chosen.length
        ? `Added ${added} highlight${added === 1 ? "" : "s"} to your Highlite Reel.`
        : `Added ${added}. The rest were already in your Highlite Reel (or it's full).`,
    );
    setSelected(new Set());
  }

  if (error && !match) {
    return (
      <div className="empty">
        <h3>Can&apos;t open this match</h3>
        <p className="muted">{error}</p>
        <Link href="/matches" className="btn">Back to matches</Link>
      </div>
    );
  }
  if (!match) return <div className="spinner" />;

  const status = MATCH_STATUS[match.status];

  const uploaded = match.faceitMatchId?.startsWith("upload-");

  return (
    <>
      <Link href="/matches" className="back">← Match history</Link>

      <div
        className={match.mapImageUrl ? "match-hero with-pic" : "match-hero"}
        style={match.mapImageUrl ? { ["--map-pic" as string]: `url("${match.mapImageUrl}")` } : undefined}
      >
        <div>
          <p className="eyebrow">{uploaded ? "Uploaded demo" : "FACEIT match"}</p>
          <h1>{mapLabel(match.mapName)}</h1>
        </div>
        <div className="hero-score">
          {match.score1 != null && match.score2 != null ? (
            <span className="hero-score-nums">
              <span className="score big">{match.score1}</span>
              <span className="hero-score-sep">:</span>
              <span className="score big">{match.score2}</span>
            </span>
          ) : null}
          <span className="hero-meta">
            {uploaded ? "Uploaded demo" : "Finished"}{match.finishedAt && <> · {timeAgo(match.finishedAt)}</>}
          </span>
        </div>
        <StatusBadge {...status} />
      </div>

      {ready && (
        <div className="room-actions">
          {match.hasReplay ? (
            <Link href={`/matches/${id}/replay`} className="btn btn-outline">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="10" r="1.5" fill="currentColor" />
                <circle cx="15" cy="14" r="1.5" fill="currentColor" /><path d="M9 10l6 4" />
              </svg>
              Watch 2D replay
            </Link>
          ) : (
            <span className="muted small">
              2D replay: press Re-scan on <Link href="/matches">Match history</Link> to make one for this match.
            </span>
          )}
        </div>
      )}

      {error && <div className="alert alert-bad">{error}</div>}
      {notice && (
        <div className="alert alert-info">
          {notice} <Link href="/fragmovie">Open the Highlite Reel builder →</Link>
        </div>
      )}

      {!ready && (
        <div className="empty">
          {inProgress ? (
            <>
              <div className="spinner" />
              <h3>{status.label}…</h3>
              <p className="muted">This usually takes a minute. The page updates on its own.</p>
            </>
          ) : isDownloadsApiBlocked(match.error) ? (
            <>
              <h3>Can&apos;t download this demo yet</h3>
              <p className="muted">
                FACEIT hasn&apos;t enabled demo downloads for this app yet (Downloads API access is pending).
                Once it&apos;s approved, press Sync now on the matches page and this match is processed automatically.
              </p>
              <p className="muted">
                Meanwhile: download the demo from the match page on faceit.com and upload it on{" "}
                <Link href="/matches">Match history</Link> → Upload demo.
              </p>
            </>
          ) : (
            <>
              <h3>{match.status === "NO_DEMO" ? "No demo for this match" : "We couldn't process this match"}</h3>
              <p className="muted">{friendlyMatchError(match.error)}</p>
            </>
          )}
        </div>
      )}

      {ready && (
        <div className="room">
          <div className="room-main">
            <div className="section-head" style={{ marginTop: 0 }}>
              <h1>
                Highlights <span className="accent">{highlights?.length ?? ""}</span>
              </h1>
              <div className="segmented small">
                <button className={mine ? "on" : ""} onClick={() => setMine(true)}>Mine</button>
                <button className={!mine ? "on" : ""} onClick={() => setMine(false)}>All players</button>
              </div>
            </div>

            {highlights === null && <div className="spinner" />}
            {highlights?.length === 0 && (
              <div className="empty">
                <h3>No highlights {mine ? "for you " : ""}in this match</h3>
                <p className="muted">
                  {mine ? "Try “All players” to see what your teammates and opponents did." : "Nothing stood out this time."}
                </p>
              </div>
            )}

            <div className="hl-grid">
              {highlights?.map((h) => (
                <HighlightCard
                  key={h.id}
                  variant="tile"
                  highlight={h}
                  selected={selected.has(h.id)}
                  onToggle={() => toggle(h.id)}
                  showPlayer={!mine}
                />
              ))}
            </div>

            {highlights && highlights.length > 0 && selected.size === 0 && (
              <p className="muted small hint">Click highlights to select them, then render clips or make a Highlite Reel.</p>
            )}
          </div>

          <aside className="room-side panel" aria-label="Render">
            <h2>Render</h2>
            <RenderOptionsForm value={options} onChange={setOptions} />
            <div className="panel-count">
              <span>Selected clips</span>
              <b>{selected.size}</b>
            </div>
            <button className="btn btn-lg btn-block" onClick={renderClips} disabled={submitting || selected.size === 0}>
              {submitting ? "Starting…" : `Render ${selected.size || ""} clip${selected.size === 1 ? "" : "s"}`.replace("  ", " ")}
            </button>
            <button className="btn btn-outline btn-block" onClick={toFragmovie} disabled={selected.size === 0}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="2" y="4" width="20" height="16" rx="2" /><path d="M2 9h20M7 4v5M12 4v5M17 4v5" />
              </svg>
              Add to Highlite Reel
            </button>
            {selected.size > 0 && (
              <button className="link small" onClick={() => setSelected(new Set())}>Clear selection</button>
            )}
            <p className="panel-note">Clips appear in Clips when they&apos;re ready. You can close this page.</p>
          </aside>
        </div>
      )}
    </>
  );
}
