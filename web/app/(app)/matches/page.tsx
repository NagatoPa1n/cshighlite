"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import ProgressBar from "@/components/ProgressBar";
import StatusBadge from "@/components/StatusBadge";
import { api, uploadDemo } from "@/lib/api";
import { friendlyMatchError, MATCH_IN_PROGRESS, matchStatus, mapColor, mapLabel, timeAgo } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Match } from "@/lib/types";

export default function MatchesPage() {
  const { me, setMe } = useMe();
  const { t } = useI18n();
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [upload, setUpload] = useState<{ name: string; percent: number } | null>(null);
  const [filter, setFilter] = useState<"all" | "highlights" | "failed">("all");
  const [map, setMap] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);

  const load = useCallback(async () => {
    try {
      setMatches(await api.matches());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const [videos, setVideos] = useState<number | null>(null);

  useEffect(() => {
    load();
    api.clips().then((c) => setVideos(c.filter((r) => r.status === "DONE").length)).catch(() => setVideos(null));
    const pending = timers.current;
    const onRescan = () => load();
    window.addEventListener("cshighlite:rescan", onRescan);
    return () => {
      pending.forEach(clearTimeout);
      window.removeEventListener("cshighlite:rescan", onRescan);
    };
  }, [load]);

  // Refresh while any match is still downloading or being parsed.
  const busy = matches?.some((m) => MATCH_IN_PROGRESS.has(m.status)) ?? false;
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [busy, load]);

  async function syncNow() {
    setSyncing(true);
    setNotice(null);
    try {
      await api.sync();
      setNotice(t.matches.looking);
      // The sync runs in the background; check back a few times.
      for (const delay of [2000, 5000, 10000, 20000]) {
        timers.current.push(window.setTimeout(load, delay));
      }
      timers.current.push(
        window.setTimeout(async () => {
          setSyncing(false);
          setNotice(null);
          api.me().then(setMe).catch(() => {});
        }, 20000),
      );
    } catch (e) {
      setSyncing(false);
      setError((e as Error).message);
    }
  }

  const [isIos, setIsIos] = useState(false);
  useEffect(() => {
    setIsIos(/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
  }, []);

  async function onFile(file: File | undefined) {
    if (!file || upload) return;
    setError(null);
    if (!/\.dem(\.(zst|gz))?$/i.test(file.name)) {
      setError(t.matches.notDemo);
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    setNotice(null);
    setUpload({ name: file.name, percent: 0 });
    try {
      await uploadDemo(file, (percent) => setUpload({ name: file.name, percent }));
      setNotice(t.matches.uploaded(file.name));
      setDropOpen(false);
      if (window.location.hash === "#upload") history.replaceState(null, "", window.location.pathname);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUpload(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  // Drop area: opened by the browser extension (/matches#upload), and shown whenever a file is dragged over the page.
  const [dropOpen, setDropOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const onFileRef = useRef(onFile);
  onFileRef.current = onFile;
  useEffect(() => {
    const fromHash = () => { if (window.location.hash === "#upload") setDropOpen(true); };
    fromHash();
    let away = 0;
    const hasFile = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes("Files"));
    const over = (e: DragEvent) => {
      if (!hasFile(e)) return;
      e.preventDefault(); // otherwise the browser opens the file instead
      setDragging(true);
      clearTimeout(away);
      away = window.setTimeout(() => setDragging(false), 300); // dragover repeats while the file is over the page
    };
    const drop = (e: DragEvent) => {
      if (!hasFile(e)) return;
      e.preventDefault();
      clearTimeout(away);
      setDragging(false);
      onFileRef.current(e.dataTransfer?.files[0]);
    };
    window.addEventListener("hashchange", fromHash);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      clearTimeout(away);
      window.removeEventListener("hashchange", fromHash);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, []);

  const all = matches ?? [];
  const stats = [
    { label: t.matches.statMatches, value: all.length },
    { label: t.matches.statHighlights, value: all.reduce((n, m) => n + m.myHighlights, 0) },
    { label: t.matches.statAces, value: all.filter((m) => m.myTags.some((tag) => tag.startsWith("ACE"))).length },
    { label: t.matches.statVideos, value: videos ?? "–" },
  ];
  const maps = Array.from(new Set(all.map((m) => m.mapName).filter((n): n is string => !!n))).sort();
  const shown = all.filter((m) =>
    (filter === "all" || (filter === "highlights" ? m.myHighlights > 0 : m.status === "FAILED" || m.status === "NO_DEMO"))
    && (!map || m.mapName === map));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t.nav.matches}</h1>
          <p className="muted page-sub">{t.matches.subtitle}</p>
          <p className="muted page-sync">
            <span className={me.autoImport ? "sync-dot" : "sync-dot off"} aria-hidden="true" />
            {me.lastSyncedAt ? t.matches.lastSynced(timeAgo(me.lastSyncedAt, t)) : t.matches.notSynced}
          </p>
        </div>
        <div className="head-actions">
          <button className="btn btn-ghost" onClick={syncNow} disabled={syncing} aria-label={t.matches.sync}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M20 12a8 8 0 01-14 5M4 12a8 8 0 0114-5M18 3v4h-4M6 21v-4h4" />
            </svg>
            <span className="btn-text">{syncing ? t.matches.syncing : t.matches.sync}</span>
          </button>
          <button className="btn" onClick={() => fileInput.current?.click()} disabled={!!upload} aria-label={t.matches.upload}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 16V4M6 10l6-6 6 6M4 20h16" />
            </svg>
            <span className="btn-text">{t.matches.upload}</span>
          </button>
          <input
            ref={fileInput}
            type="file"
            // iPhone/iPad grey out .dem and .dem.zst files when "accept" is set (iOS doesn't know these types),
            // so there we allow any file and check the name ourselves in onFile.
            accept={isIos ? undefined : ".dem,.gz,.zst"}
            hidden
            onChange={(e) => onFile(e.target.files?.[0])}
          />
        </div>
      </div>

      {!me.steamId && (
        <div className="alert alert-warn">{t.matches.noSteam}</div>
      )}
      {error && <div className="alert alert-bad">{error}</div>}
      {notice && <div className="alert alert-info">{notice}</div>}
      {(dropOpen || dragging) && !upload && (
        <button type="button" className={dragging ? "drop-demo over" : "drop-demo"} onClick={() => fileInput.current?.click()}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M12 16V4M6 10l6-6 6 6M4 20h16" />
          </svg>
          <b>{t.matches.dropTitle}</b>
          <span className="muted small">{t.matches.dropText}</span>
        </button>
      )}
      {upload && (
        <div className="upload">
          <span className="upload-name">{t.matches.uploading(upload.name)}</span>
          <ProgressBar value={upload.percent} label={t.matches.uploading(upload.name)} />
          <span className="muted">{upload.percent}%</span>
        </div>
      )}

      {matches === null && !error && <div className="spinner" />}

      {matches?.length === 0 && (
        <div className="empty">
          <h3>{t.matches.none}</h3>
          <p className="muted">{t.matches.noneText}</p>
        </div>
      )}

      {matches && matches.length > 0 && (
        <>
          <div className="stat-row">
            {stats.map((st) => (
              <div key={st.label} className="stat">
                <span className="stat-label">{st.label}</span>
                <b className="stat-value">{st.value}</b>
              </div>
            ))}
          </div>

          <div className="match-filters">
            <div className="chips" role="group" aria-label={t.matches.filterLabel}>
              {(["all", "highlights", "failed"] as const).map((f) => (
                <button key={f} type="button" aria-pressed={filter === f} className={filter === f ? "chip on" : "chip"} onClick={() => setFilter(f)}>
                  {f === "all" ? t.matches.filterAll : f === "highlights" ? t.matches.filterHighlights : t.matches.filterFailed}
                </button>
              ))}
            </div>
            <label className="sr-only" htmlFor="map-filter">{t.matches.allMaps}</label>
            <select id="map-filter" className="chip map-select" value={map} onChange={(e) => setMap(e.target.value)}>
              <option value="">{t.matches.allMaps}</option>
              {maps.map((n) => <option key={n} value={n}>{mapLabel(n, t)}</option>)}
            </select>
          </div>

          {shown.length === 0 && <p className="muted empty-filter">{t.matches.noneFiltered}</p>}

          <div className="match-cards">
            {shown.map((m) => {
              const status = matchStatus(m.status, t);
              const ready = m.status === "READY";
              const hasScore = m.score1 != null && m.score2 != null;
              return (
                <Link key={m.id} href={`/matches/${m.id}`} className="match-card">
                  {m.mapImageUrl ? (
                    <span className="match-pic" style={{ backgroundImage: `url(${m.mapImageUrl})` }}>
                      <span className="match-pic-name">{mapLabel(m.mapName, t)}</span>
                    </span>
                  ) : (
                    <span className="match-pic" style={{ background: mapColor(m.mapName) }}>
                      <span className="match-pic-name">{mapLabel(m.mapName, t)}</span>
                    </span>
                  )}
                  <span className="match-main">
                    <span className="match-title">{mapLabel(m.mapName, t)}</span>
                    <span className="match-sub">
                      {m.faceitMatchId?.startsWith("upload-") ? t.common.uploadedDemo : "FACEIT"}
                      {m.finishedAt && <> · {timeAgo(m.finishedAt, t)}</>}
                    </span>
                    {m.error && (m.status === "FAILED" || m.status === "NO_DEMO") && (
                      <span className="match-sub match-error">{friendlyMatchError(m.error, t)}</span>
                    )}
                  </span>
                  <span className="score">{hasScore ? <>{m.score1}<i>:</i>{m.score2}</> : "–"}</span>
                  <span className="match-tags">
                    {ready ? (
                      m.myTags.length > 0 ? (
                        m.myTags.map((tag, i) => <span key={`${i}-${tag}`} className={tag.startsWith("ACE") ? "tag tag-ace" : "tag tag-soft"}>{tag}</span>)
                      ) : (
                        <span className="hl-count">{t.common.highlights(m.myHighlights)}</span>
                      )
                    ) : (
                      <StatusBadge {...status} />
                    )}
                  </span>
                  <span className={ready && m.myHighlights > 0 ? "match-open hot" : "match-open"}>
                    {ready ? (m.myHighlights > 0 ? t.matches.open : t.matches.view) : MATCH_IN_PROGRESS.has(m.status) ? t.matches.scanning : t.matches.details}
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                  </span>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
