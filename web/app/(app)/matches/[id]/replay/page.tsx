"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import ReplayViewer from "@/components/ReplayViewer";
import { api, ApiError } from "@/lib/api";
import { mapLabel } from "@/lib/format";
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
        if (!r.rounds?.length) setError({ missing: true, message: "This demo has no rounds to show." });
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
      <Link href={`/matches/${id}`} className="back">← Match room</Link>
      <div className="rp-head">
        <div>
          <p className="eyebrow">2D replay</p>
          <h1>{mapLabel(match?.mapName ?? replay?.map ?? null)}</h1>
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
              <h3>No 2D replay for this match yet</h3>
              <p className="muted">
                Matches parsed before the 2D replay existed don&apos;t have one. Press <b>Re-scan</b> on{" "}
                <Link href="/matches">Match history</Link> and open this page again in a minute.
              </p>
            </>
          ) : (
            <>
              <h3>Can&apos;t load the replay</h3>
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
