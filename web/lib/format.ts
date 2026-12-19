import type { Dict } from "./i18n/en";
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
export function mapLabel(mapName: string | null, t?: Dict): string {
  if (!mapName) return t?.errors.unknownMap ?? "Unknown map";
  const name = mapName.replace(/^(de|cs|ar)_/, "");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function mapColor(mapName: string | null): string {
  const key = (mapName ?? "").replace(/^(de|cs|ar)_/, "");
  return MAP_COLORS[key] ?? "#5b6170";
}

export function timeAgo(iso: string | null, t: Dict): string {
  if (!iso) return "";
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return t.time.justNow;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t.time.minAgo(minutes);
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t.time.hoursAgo(hours);
  const days = Math.round(hours / 24);
  if (days < 14) return t.time.daysAgo(days);
  return new Date(iso).toLocaleDateString(t.dateLocale);
}

export function duration(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const MATCH_TONE: Record<MatchStatus, string> = {
  NEW: "busy",
  DOWNLOADING: "busy",
  PARSING: "busy",
  READY: "ok",
  NO_DEMO: "muted",
  FAILED: "bad",
};

export function matchStatus(status: MatchStatus, t: Dict): { label: string; tone: string } {
  return { label: t.matchStatus[status], tone: MATCH_TONE[status] };
}

/** True when FACEIT refused the demo download because the app has no Downloads API access yet. */
export function isDownloadsApiBlocked(error: string | null): boolean {
  return !!error && error.includes("403") && error.includes("/download/");
}

export function friendlyMatchError(error: string | null, t: Dict): string {
  if (!error) return t.errors.unknown;
  if (isDownloadsApiBlocked(error)) return t.errors.downloadsBlocked;
  return error.length > 90 ? error.slice(0, 90) + "…" : error;
}

export const MATCH_IN_PROGRESS = new Set<MatchStatus>(["NEW", "DOWNLOADING", "PARSING"]);

const RENDER_TONE: Record<RenderStatus, string> = {
  QUEUED: "busy",
  RECORDING: "busy",
  ENCODING: "busy",
  DONE: "ok",
  FAILED: "bad",
};

export function renderStatus(status: RenderStatus, t: Dict): { label: string; tone: string } {
  return { label: t.renderStatus[status], tone: RENDER_TONE[status] };
}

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

/** "18 January 2027" in the page's language, for Pro end dates. */
export function longDate(iso: string, t: Dict): string {
  return new Date(iso).toLocaleDateString(t.dateLocale, { day: "numeric", month: "long", year: "numeric" });
}

/** 25000 → "25 000" (space between thousands, as prices are written in Uzbekistan). */
export function som(amount: number): string {
  return String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}
