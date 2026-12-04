"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import HighlightCard from "@/components/HighlightCard";
import RenderOptionsForm, { DEFAULT_CLIP_OPTIONS } from "@/components/RenderOptionsForm";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { friendlyMatchError, isDownloadsApiBlocked, MATCH_IN_PROGRESS, MATCH_STATUS, mapColor, mapLabel, timeAgo } from "@/lib/format";
import { addToFragmovie } from "@/lib/fragmovie";
import type { Highlight, Match, RenderOptions } from "@/lib/types";

export default function MatchRoomPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [match, setMatch] = useState<Match | null>(null);
  const [highlights, setHighlights] = useState<Highlight[] | null>(null);
  const [mine, setMine] = useState(true);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [options, setOptions] = useState<RenderOptions>(DEFAULT_CLIP_OPTIONS);
  const [showOptions, setShowOptions] = useState(false);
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
        ? `Added ${added} highlight${added === 1 ? "" : "s"} to your fragmovie.`
        : `Added ${added}. The rest were already in your fragmovie (or it's full).`,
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

  return (
    <>
      <Link href="/matches" className="back">← Matches</Link>

      <div
        className={match.mapImageUrl ? "match-hero with-pic" : "match-hero"}
        style={{
          ["--map" as string]: mapColor(match.mapName),
          ...(match.mapImageUrl ? { ["--map-pic" as string]: `url("${match.mapImageUrl}")` } : {}),
        }}
      >
        <div>
          <p className="eyebrow">{match.faceitMatchId?.startsWith("upload-") ? "Uploaded demo" : "FACEIT match"}</p>
          <h1>
            {mapLabel(match.mapName)}
            {match.score1 != null && match.score2 != null && (
              <span className="score big">{match.score1} : {match.score2}</span>
            )}
          </h1>
          <p className="muted">{match.finishedAt && timeAgo(match.finishedAt)}</p>
        </div>
        <StatusBadge {...status} />
      </div>

      {error && <div className="alert alert-bad">{error}</div>}
      {notice && (
        <div className="alert alert-info">
          {notice} <Link href="/fragmovie">Open the fragmovie builder →</Link>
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
                <Link href="/matches">My matches</Link> → Upload demo.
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
        <>
          <div className="section-head">
            <h2>Highlights</h2>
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

          <div className="hl-list">
            {highlights?.map((h) => (
              <HighlightCard
                key={h.id}
                highlight={h}
                selected={selected.has(h.id)}
                onToggle={() => toggle(h.id)}
                showPlayer={!mine}
              />
            ))}
          </div>

          {highlights && highlights.length > 0 && selected.size === 0 && (
            <p className="muted small hint">Select highlights to render clips or add them to a fragmovie.</p>
          )}
        </>
      )}

      {selected.size > 0 && (
        <div className="action-bar">
          <div className="action-bar-inner">
            <div className="action-summary">
              <b>{selected.size}</b> selected
              <button className="link" onClick={() => setShowOptions((v) => !v)}>
                {showOptions ? "Hide options" : "Clip options"}
              </button>
            </div>
            {showOptions && <RenderOptionsForm value={options} onChange={setOptions} />}
            <div className="action-buttons">
              <button className="btn btn-ghost" onClick={() => setSelected(new Set())}>Clear</button>
              <button className="btn btn-ghost" onClick={toFragmovie}>Add to fragmovie</button>
              <button className="btn" onClick={renderClips} disabled={submitting}>
                {submitting ? "Starting…" : `Render ${selected.size} clip${selected.size === 1 ? "" : "s"}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
