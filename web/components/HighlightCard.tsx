import { duration, HIGHLIGHT_TONE, mapLabel } from "@/lib/format";
import type { Highlight } from "@/lib/types";

interface Props {
  highlight: Highlight;
  selected?: boolean;
  onToggle?: () => void;
  showPlayer?: boolean;
  showMap?: boolean;
  actions?: React.ReactNode;
}

export default function HighlightCard({ highlight: h, selected, onToggle, showPlayer, showMap, actions }: Props) {
  const content = (
    <>
      {onToggle && (
        <span className={selected ? "check checked" : "check"} aria-hidden="true">
          {selected && "✓"}
        </span>
      )}
      <span className={`tag tag-${HIGHLIGHT_TONE[h.type]}`}>{h.label}</span>
      <span className="hl-main">
        <span className="hl-title">{h.title}</span>
        <span className="hl-meta">
          {showPlayer && h.playerName && <>{h.playerName} · </>}
          {showMap && <>{mapLabel(h.mapName)} · </>}
          Round {h.round} · {duration(h.seconds)}
          {h.detail && <> · {h.detail}</>}
        </span>
      </span>
      <span className="hl-score" title="Highlight score">{h.score}</span>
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
