"use client";

import { duration, HIGHLIGHT_TONE, mapLabel } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { highlightDetail, highlightTitle } from "@/lib/i18n/highlight";
import type { Highlight } from "@/lib/types";

interface Props {
  highlight: Highlight;
  selected?: boolean;
  onToggle?: () => void;
  showPlayer?: boolean;
  showMap?: boolean;
  actions?: React.ReactNode;
  /** "tile": big selectable card (match room). "row": compact line with a small picture (lists). */
  variant?: "tile" | "row";
}

export default function HighlightCard({
  highlight: h, selected, onToggle, showPlayer, showMap, actions, variant = "row",
}: Props) {
  const { t } = useI18n();
  const title = highlightTitle(h.title, t);
  const tag = <span className={`tag tag-${HIGHLIGHT_TONE[h.type]}`}>{h.label}</span>;
  const meta = (
    <>
      {showPlayer && h.playerName && <>{h.playerName} · </>}
      {showMap && <>{mapLabel(h.mapName, t)} · </>}
      {variant === "row" && <>{t.common.round(h.round)} · </>}
      {duration(h.seconds)}
      {h.detail && <> · {highlightDetail(h.detail, t)}</>}
    </>
  );

  if (variant === "tile") {
    const body = (
      <>
        <span className="hl-tile-pic">
          {tag}
          <span className="hl-tile-play" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="#fff" /></svg>
          </span>
          <span className="hl-tile-len">{duration(h.seconds)}</span>
        </span>
        <span className="hl-tile-body">
          <span className="hl-tile-text">
            <span className="hl-tile-title">{title}</span>
            <span className="hl-tile-meta">
              {showPlayer && h.playerName && <>{h.playerName} · </>}
              {t.common.round(h.round)}
              <span className="hl-tile-meta-score"> · {t.common.scoreShort(h.score)}</span>
            </span>
          </span>
          <span className="hl-tile-score" title={t.common.highlightScore}>{h.score}</span>
        </span>
        {onToggle && (
          <span className="hl-tile-check" aria-hidden="true">
            {selected && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0b0b0c" strokeWidth="3"><path d="M5 12l5 5 9-10" /></svg>}
          </span>
        )}
      </>
    );
    return onToggle ? (
      <button type="button" className={selected ? "hl-tile selected" : "hl-tile"} onClick={onToggle} aria-pressed={selected}>
        {body}
      </button>
    ) : (
      <div className="hl-tile">{body}</div>
    );
  }

  const content = (
    <>
      {onToggle && (
        <span className={selected ? "check checked" : "check"} aria-hidden="true">
          {selected && "✓"}
        </span>
      )}
      <span className="hl-thumb">{tag}</span>
      <span className="hl-main">
        <span className="hl-title">{title}</span>
        <span className="hl-meta">{meta}</span>
      </span>
      <span className="hl-score" title={t.common.highlightScore}>{h.score}</span>
      {actions}
    </>
  );

  if (onToggle) {
    return (
      <button type="button" className={selected ? "hl-card selected" : "hl-card"} onClick={onToggle} aria-pressed={selected}>
        {content}
      </button>
    );
  }
  return <div className="hl-card">{content}</div>;
}
