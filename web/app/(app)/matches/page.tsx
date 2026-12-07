"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import StatusBadge from "@/components/StatusBadge";
import { api, uploadDemo } from "@/lib/api";
import { friendlyMatchError, MATCH_IN_PROGRESS, MATCH_STATUS, mapColor, mapLabel, timeAgo } from "@/lib/format";
import type { Match } from "@/lib/types";

export default function MatchesPage() {
  const { me, setMe } = useMe();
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
      setNotice("Looking for new matches on FACEIT…");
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
    if (!window.confirm("Scan all your demos for highlights again? Matches are briefly unavailable while they are re-parsed.")) return;
    setRescanning(true);
    setNotice(null);
    try {
      const { queued } = await api.reparse();
      setNotice(queued ? `Re-scanning ${queued} match${queued === 1 ? "" : "es"}…` : "No stored demos to re-scan.");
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
      setNotice(`${file.name} uploaded. Finding highlights…`);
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
          <h1>Match history</h1>
          <p className="muted">
            {me.lastSyncedAt ? `Last synced ${timeAgo(me.lastSyncedAt)}` : "Not synced yet"}
          </p>
        </div>
        <div className="head-actions">
          <label className="toggle" title="Import new FACEIT matches automatically">
            <input type="checkbox" checked={me.autoImport} onChange={(e) => toggleAutoImport(e.target.checked)} />
            <span>Auto-import</span>
          </label>
          <button className="btn btn-ghost btn-sm" onClick={() => fileInput.current?.click()} disabled={!!upload}>
            Upload demo
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".dem,.gz,.zst"
            hidden
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <button className="btn btn-ghost btn-sm" onClick={rescan} disabled={rescanning || busy}
                  title="Find highlights in your stored demos again with the latest rules">
            {rescanning ? "Re-scanning…" : "Re-scan"}
          </button>
          <button className="btn btn-sm" onClick={syncNow} disabled={syncing}>
            {syncing ? "Syncing…" : "Sync now"}
          </button>
        </div>
      </div>

      {!me.steamId && (
        <div className="alert alert-warn">
          We couldn&apos;t find a CS2 account on your FACEIT profile, so we can&apos;t tell which highlights are yours.
          Link CS2 on FACEIT, then press Sync now.
        </div>
      )}
      {error && <div className="alert alert-bad">{error}</div>}
      {notice && <div className="alert alert-info">{notice}</div>}
      {upload && (
        <div className="upload">
          <span>Uploading {upload.name}</span>
          <div className="progress"><div style={{ width: `${upload.percent}%` }} /></div>
          <span className="muted">{upload.percent}%</span>
        </div>
      )}

      {latest && (
        <section className="new-strip" aria-label="New highlights">
          <div>
            <p className="eyebrow">New from your last match</p>
            <div className="new-strip-title">
              {mapLabel(latest.mapName)}
              {latest.score1 != null && latest.score2 != null && <> {latest.score1} : {latest.score2}</>}
              {" · "}we found {latest.myTags.length > 0 ? latest.myTags.join(", ") : `${latest.myHighlights} highlights`}
            </div>
          </div>
          <Link href={`/matches/${latest.id}`} className="btn">Render highlights</Link>
        </section>
      )}

      {matches === null && !error && <div className="spinner" />}

      {matches?.length === 0 && (
        <div className="empty">
          <h3>No matches yet</h3>
          <p className="muted">
            Play a CS2 match on FACEIT and press Sync now, or upload a .dem file to try it out.
          </p>
        </div>
      )}

      {matches && matches.length > 0 && (
        <div className="match-table">
          <div className="match-table-head" aria-hidden="true">
            <span>Map</span>
            <span>Score</span>
            <span>Highlights</span>
            <span>Clips</span>
          </div>
          {matches.map((m) => {
            const status = MATCH_STATUS[m.status];
            const ready = m.status === "READY";
            return (
              <Link key={m.id} href={`/matches/${m.id}`} className="match-row">
                <span className="match-map">
                  {m.mapImageUrl ? (
                    <img className="map-tile map-pic" src={m.mapImageUrl} alt="" loading="lazy" />
                  ) : (
                    <span className="map-tile" style={{ background: mapColor(m.mapName) }}>
                      {mapLabel(m.mapName).slice(0, 2)}
                    </span>
                  )}
                  <span className="match-main">
                    <span className="match-title">{mapLabel(m.mapName)}</span>
                    <span className="match-sub">
                      {m.faceitMatchId?.startsWith("upload-") ? "Uploaded demo" : "FACEIT"}
                      {m.finishedAt && <> · {timeAgo(m.finishedAt)}</>}
                      {m.error && (m.status === "FAILED" || m.status === "NO_DEMO") && (
                        <span className="match-error"> · {friendlyMatchError(m.error)}</span>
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
                      <span className="hl-count">
                        {m.myHighlights} highlight{m.myHighlights === 1 ? "" : "s"}
                      </span>
                    )
                  ) : (
                    <StatusBadge {...status} />
                  )}
                </span>
                <span className="match-action">
                  <span className={ready && m.myHighlights > 0 ? "btn btn-sm" : "btn btn-dark btn-sm"}>
                    {ready ? "View" : MATCH_IN_PROGRESS.has(m.status) ? "Scanning…" : "Details"}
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
