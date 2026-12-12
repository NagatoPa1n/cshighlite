"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import ReplayViewer from "@/components/ReplayViewer";
import { api, ApiError } from "@/lib/api";
import { mapLabel } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { CutRequest, Highlight, Match, RenderOptions, Replay } from "@/lib/types";

export default function ReplayPage() {
  return (
    <Suspense fallback={<div className="spinner" />}>
      <ReplayPageInner />
    </Suspense>
  );
}

function ReplayPageInner() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { me } = useMe();
  const { t } = useI18n();
  const [match, setMatch] = useState<Match | null>(null);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [error, setError] = useState<{ missing: boolean; message: string } | null>(null);

  useEffect(() => {
    let gone = false;
    api.match(id).then((m) => !gone && setMatch(m)).catch(() => {});
    api.matchHighlights(id, true).then((h) => !gone && setHighlights(h)).catch(() => {});
    api.replay(id)
      .then((r) => {
        if (gone) return;
        if (!r.rounds?.length) setError({ missing: true, message: "" });
        else setReplay(r);
      })
      .catch((e) => !gone && setError({ missing: e instanceof ApiError && e.status === 404, message: e.message }));
    return () => {
      gone = true;
    };
  }, [id]);

  const round = Number(search.get("round")) || undefined;

  // A clip cut in the replay: save it as a highlight of the match, render it, open its page.
  async function renderCut(cut: CutRequest, options: RenderOptions) {
    const highlight = await api.createCut(id, cut);
    setHighlights((list) => [...list, highlight]);
    const jobs = await api.renderClips([highlight.id], options);
    router.push(`/renders/${jobs[0].id}`);
  }

  return (
    <>
      <Link href={`/matches/${id}`} className="back">{t.replayPage.back}</Link>
      <div className="rp-head">
        <div>
          <p className="eyebrow">{t.replayPage.eyebrow}</p>
          <h1>{mapLabel(match?.mapName ?? replay?.map ?? null, t)}</h1>
        </div>
        {match?.score1 != null && match?.score2 != null && (
          <span className="hero-score-nums">
            <span className="score big">{match.score1}</span>
            <span className="hero-score-sep">:</span>
            <span className="score big">{match.score2}</span>
          </span>
        )}
      </div>

      {error ? (
        <div className="empty">
          {error.missing ? (
            <>
              <h3>{t.replayPage.noReplay}</h3>
              <p className="muted">
                {t.replayPage.noReplayText} <b>{t.replayPage.rescan}</b> {t.replayPage.on}{" "}
                <Link href="/matches">{t.common.matchHistory}</Link> {t.replayPage.noReplayEnd}
              </p>
            </>
          ) : (
            <>
              <h3>{t.replayPage.cantLoad}</h3>
              <p className="muted">{error.message}</p>
            </>
          )}
        </div>
      ) : !replay ? (
        <div className="spinner" />
      ) : (
        <ReplayViewer
          replay={replay}
          matchId={id}
          mySteamId={me.steamId}
          highlights={highlights}
          initialRound={round}
          onRenderCut={renderCut}
        />
      )}
    </>
  );
}
