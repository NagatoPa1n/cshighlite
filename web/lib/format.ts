import type { HighlightType, MatchStatus, RenderStatus } from "./types";

const MAP_COLORS: Record<string, string> = {
  mirage: "#c4935a",
  inferno: "#b5502e",
  dust2: "#d1a85f",
  nuke: "#3d7ea6",
  ancient: "#4f8a5b",
  anubis: "#c9a227",
  vertigo: "#6b8fb3",
  overpass: "#5f9384",
  train: "#7d8590",
};

/** "de_mirage" → "Mirage" */
export function mapLabel(mapName: string | null): string {
  if (!mapName) return "Unknown map";
  const name = mapName.replace(/^(de|cs|ar)_/, "");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function mapColor(mapName: string | null): string {
  const key = (mapName ?? "").replace(/^(de|cs|ar)_/, "");
  return MAP_COLORS[key] ?? "#5b6170";
}

export function timeAgo(iso: string | null): string {
  if (!iso) return "";
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 14) return `${days} d ago`;
  return new Date(iso).toLocaleDateString();
}

export function duration(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export const MATCH_STATUS: Record<MatchStatus, { label: string; tone: string }> = {
  NEW: { label: "Queued", tone: "busy" },
  DOWNLOADING: { label: "Downloading demo", tone: "busy" },
  PARSING: { label: "Finding highlights", tone: "busy" },
  READY: { label: "Ready", tone: "ok" },
  NO_DEMO: { label: "No demo", tone: "muted" },
  FAILED: { label: "Failed", tone: "bad" },
};

/** True when FACEIT refused the demo download because the app has no Downloads API access yet. */
export function isDownloadsApiBlocked(error: string | null): boolean {
  return !!error && error.includes("403") && error.includes("/download/");
}

export function friendlyMatchError(error: string | null): string {
  if (!error) return "Unknown error";
  if (isDownloadsApiBlocked(error)) return "FACEIT demo downloads aren't enabled for this app yet";
  return error.length > 90 ? error.slice(0, 90) + "…" : error;
}

export const MATCH_IN_PROGRESS = new Set<MatchStatus>(["NEW", "DOWNLOADING", "PARSING"]);

export const RENDER_STATUS: Record<RenderStatus, { label: string; tone: string }> = {
  QUEUED: { label: "Queued", tone: "busy" },
  RECORDING: { label: "Recording", tone: "busy" },
  ENCODING: { label: "Encoding", tone: "busy" },
  DONE: { label: "Done", tone: "ok" },
  FAILED: { label: "Failed", tone: "bad" },
};

export const RENDER_FINISHED = new Set<RenderStatus>(["DONE", "FAILED"]);

export const HIGHLIGHT_TONE: Record<HighlightType, string> = {
  ACE: "ace",
  FOUR_K: "fourk",
  THREE_K: "threek",
  CLUTCH: "clutch",
  ENTRY: "entry",
  SPECIAL: "special",
  CUSTOM: "special",
};
