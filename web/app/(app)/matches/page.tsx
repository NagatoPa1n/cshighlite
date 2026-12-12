"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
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
  const [rescanning, setRescanning] = useState(false);
  const [upload, setUpload] = useState<{ name: string; percent: number } | null>(null);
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

  useEffect(() => {
    load();
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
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

  async function rescan() {
    if (!window.confirm(t.matches.rescanConfirm)) return;
    setRescanning(true);
    setNotice(null);
    try {
      const { queued } = await api.reparse();
      setNotice(queued ? t.matches.rescanQueued(queued) : t.matches.noDemos);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRescanning(false);
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setNotice(null);
    setUpload({ name: file.name, percent: 0 });
    try {
      await uploadDemo(file, (percent) => setUpload({ name: file.name, percent }));
      setNotice(t.matches.uploaded(file.name));
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUpload(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function toggleAutoImport(autoImport: boolean) {
    try {
      setMe(await api.updateMe({ autoImport }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  // The newest processed match where the player has highlights, for the strip at the top.
  const latest = matches?.find((m) => m.status === "READY" && m.myHighlights > 0) ?? null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t.common.matchHistory}</h1>
          <p className="muted">
            {me.lastSyncedAt ? t.matches.lastSynced(timeAgo(me.lastSyncedAt, t)) : t.matches.notSynced}
          </p>
        </div>
        <div className="head-actions">
          <label className="toggle" title={t.matches.autoImportTitle}>
            <input type="checkbox" checked={me.autoImport} onChange={(e) => toggleAutoImport(e.target.checked)} />
            <span>{t.matches.autoImport}</span>
          </label>
          <button className="btn btn-ghost btn-sm" onClick={() => fileInput.current?.click()} disabled={!!upload}>
            {t.matches.upload}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".dem,.gz,.zst"
            hidden
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <button className="btn btn-ghost btn-sm" onClick={rescan} disabled={rescanning || busy}
                  title={t.matches.rescanTitle}>
            {rescanning ? t.matches.rescanning : t.matches.rescan}
          </button>
          <button className="btn btn-sm" onClick={syncNow} disabled={syncing}>
            {syncing ? t.matches.syncing : t.matches.sync}
          </button>
        </div>
      </div>

      {!me.steamId && (
        <div className="alert alert-warn">{t.matches.noSteam}</div>
      )}
      {error && <div className="alert alert-bad">{error}</div>}
      {notice && <div className="alert alert-info">{notice}</div>}
      {upload && (
        <div className="upload">
          <span>{t.matches.uploading(upload.name)}</span>
          <div className="progress"><div style={{ width: `${upload.percent}%` }} /></div>
          <span className="muted">{upload.percent}%</span>
        </div>
      )}

      {latest && (
        <section className="new-strip" aria-label={t.matches.newHighlights}>
          <div>
            <p className="eyebrow">{t.matches.newFromLast}</p>
            <div className="new-strip-title">
              {mapLabel(latest.mapName, t)}
              {latest.score1 != null && latest.score2 != null && <> {latest.score1} : {latest.score2}</>}
              {" · "}{t.matches.weFound} {latest.myTags.length > 0 ? latest.myTags.join(", ") : t.common.highlights(latest.myHighlights)}
            </div>
          </div>
          <Link href={`/matches/${latest.id}`} className="btn">{t.matches.renderHighlights}</Link>
        </section>
      )}

      {matches === null && !error && <div className="spinner" />}

      {matches?.length === 0 && (
        <div className="empty">
          <h3>{t.matches.none}</h3>
          <p className="muted">{t.matches.noneText}</p>
        </div>
      )}

      {matches && matches.length > 0 && (
        <div className="match-table">
          <div className="match-table-head" aria-hidden="true">
            <span>{t.matches.colMap}</span>
            <span>{t.matches.colScore}</span>
            <span>{t.matches.colHighlights}</span>
            <span>{t.matches.colClips}</span>
          </div>
          {matches.map((m) => {
            const status = matchStatus(m.status, t);
            const ready = m.status === "READY";
            return (
              <Link key={m.id} href={`/matches/${m.id}`} className="match-row">
                <span className="match-map">
                  {m.mapImageUrl ? (
                    <img className="map-tile map-pic" src={m.mapImageUrl} alt="" loading="lazy" />
                  ) : (
                    <span className="map-tile" style={{ background: mapColor(m.mapName) }}>
                      {mapLabel(m.mapName, t).slice(0, 2)}
                    </span>
                  )}
                  <span className="match-main">
                    <span className="match-title">{mapLabel(m.mapName, t)}</span>
                    <span className="match-sub">
                      {m.faceitMatchId?.startsWith("upload-") ? t.common.uploadedDemo : "FACEIT"}
                      {m.finishedAt && <> · {timeAgo(m.finishedAt, t)}</>}
                      {m.error && (m.status === "FAILED" || m.status === "NO_DEMO") && (
                        <span className="match-error"> · {friendlyMatchError(m.error, t)}</span>
                      )}
                    </span>
                  </span>
                </span>
                <span className="score">
                  {m.score1 != null && m.score2 != null ? `${m.score1} : ${m.score2}` : "–"}
                </span>
                <span className="match-tags">
                  {ready ? (
                    m.myTags.length > 0 ? (
                      m.myTags.map((t, i) => <span key={`${i}-${t}`} className={t.startsWith("ACE") ? "tag tag-ace" : "tag"}>{t}</span>)
                    ) : (
                      <span className="hl-count">{t.common.highlights(m.myHighlights)}</span>
                    )
                  ) : (
                    <StatusBadge {...status} />
                  )}
                </span>
                <span className="match-action">
                  <span className={ready && m.myHighlights > 0 ? "btn btn-sm" : "btn btn-dark btn-sm"}>
                    {ready ? t.matches.view : MATCH_IN_PROGRESS.has(m.status) ? t.matches.scanning : t.matches.details}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
