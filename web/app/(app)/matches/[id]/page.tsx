"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import HighlightCard from "@/components/HighlightCard";
import RenderOptionsForm, { DEFAULT_CLIP_STYLE_OPTIONS } from "@/components/RenderOptionsForm";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { friendlyMatchError, isDownloadsApiBlocked, MATCH_IN_PROGRESS, matchStatus, mapLabel, timeAgo } from "@/lib/format";
import { addToFragmovie } from "@/lib/fragmovie";
import { useI18n } from "@/lib/i18n";
import type { Highlight, Match, RenderOptions } from "@/lib/types";

export default function MatchRoomPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t } = useI18n();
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
    setNotice(added === chosen.length ? t.room.added(added) : t.room.addedSome(added));
    setSelected(new Set());
  }

  if (error && !match) {
    return (
      <div className="empty">
        <h3>{t.room.cantOpen}</h3>
        <p className="muted">{error}</p>
        <Link href="/matches" className="btn">{t.room.back}</Link>
      </div>
    );
  }
  if (!match) return <div className="spinner" />;

  const status = matchStatus(match.status, t);

  const uploaded = match.faceitMatchId?.startsWith("upload-");

  return (
    <>
      <Link href="/matches" className="back">← {t.common.matchHistory}</Link>

      <div
        className={match.mapImageUrl ? "match-hero with-pic" : "match-hero"}
        style={match.mapImageUrl ? { ["--map-pic" as string]: `url("${match.mapImageUrl}")` } : undefined}
      >
        <div>
          <p className="eyebrow">{uploaded ? t.common.uploadedDemo : t.room.faceitMatch}</p>
          <h1>{mapLabel(match.mapName, t)}</h1>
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
            {uploaded ? t.common.uploadedDemo : t.room.finished}{match.finishedAt && <> · {timeAgo(match.finishedAt, t)}</>}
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
              {t.room.watchReplay}
            </Link>
          ) : (
            <span className="muted small">
              {t.room.replayHint} <Link href="/matches">{t.common.matchHistory}</Link> {t.room.replayHintEnd}
            </span>
          )}
        </div>
      )}

      {error && <div className="alert alert-bad">{error}</div>}
      {notice && (
        <div className="alert alert-info">
          {notice} <Link href="/fragmovie">{t.room.openBuilder}</Link>
        </div>
      )}

      {!ready && (
        <div className="empty">
          {inProgress ? (
            <>
              <div className="spinner" />
              <h3>{status.label}…</h3>
              <p className="muted">{t.room.usually}</p>
            </>
          ) : isDownloadsApiBlocked(match.error) ? (
            <>
              <h3>{t.room.cantDownload}</h3>
              <p className="muted">{t.room.cantDownloadText}</p>
              <p className="muted">
                {t.room.meanwhile}{" "}
                <Link href="/matches">{t.common.matchHistory}</Link> {t.room.meanwhileEnd}
              </p>
            </>
          ) : (
            <>
              <h3>{match.status === "NO_DEMO" ? t.room.noDemo : t.room.couldntProcess}</h3>
              <p className="muted">{friendlyMatchError(match.error, t)}</p>
            </>
          )}
        </div>
      )}

      {ready && (
        <div className="room">
          <div className="room-main">
            <div className="section-head" style={{ marginTop: 0 }}>
              <h1>
                {t.room.highlights} <span className="accent">{highlights?.length ?? ""}</span>
              </h1>
              <div className="segmented small">
                <button className={mine ? "on" : ""} onClick={() => setMine(true)}>{t.room.mine}</button>
                <button className={!mine ? "on" : ""} onClick={() => setMine(false)}>{t.room.allPlayers}</button>
              </div>
            </div>

            {highlights === null && <div className="spinner" />}
            {highlights?.length === 0 && (
              <div className="empty">
                <h3>{mine ? t.room.noneMine : t.room.noneAll}</h3>
                <p className="muted">
                  {mine ? t.room.tryAll : t.room.nothing}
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
              <p className="muted small hint">{t.room.hint}</p>
            )}
          </div>

          <aside className="room-side panel" aria-label={t.room.render}>
            <h2>{t.room.render}</h2>
            <RenderOptionsForm value={options} onChange={setOptions} />
            <div className="panel-count">
              <span>{t.room.selected}</span>
              <b>{selected.size}</b>
            </div>
            <button className="btn btn-lg btn-block" onClick={renderClips} disabled={submitting || selected.size === 0}>
              {submitting ? t.common.starting : t.room.renderN(selected.size)}
            </button>
            <button className="btn btn-outline btn-block" onClick={toFragmovie} disabled={selected.size === 0}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="2" y="4" width="20" height="16" rx="2" /><path d="M2 9h20M7 4v5M12 4v5M17 4v5" />
              </svg>
              {t.room.addToReel}
            </button>
            {selected.size > 0 && (
              <button className="link small" onClick={() => setSelected(new Set())}>{t.room.clear}</button>
            )}
            <p className="panel-note">{t.room.note}</p>
          </aside>
        </div>
      )}
    </>
  );
}
