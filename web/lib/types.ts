// JSON shapes returned by the backend (see backend/.../web/Dtos.java).

export type MatchStatus = "NEW" | "DOWNLOADING" | "PARSING" | "READY" | "NO_DEMO" | "FAILED";
export type HighlightType = "ACE" | "FOUR_K" | "THREE_K" | "CLUTCH" | "ENTRY" | "SPECIAL";
export type RenderStatus = "QUEUED" | "RECORDING" | "ENCODING" | "DONE" | "FAILED";

export interface Me {
  id: number;
  nickname: string;
  avatarUrl: string | null;
  steamId: string | null;
  plan: "FREE" | "PRO";
  autoImport: boolean;
  lastSyncedAt: string | null;
}

export interface Match {
  id: number;
  faceitMatchId: string | null;
  mapName: string | null;
  mapImageUrl: string | null;
  score1: number | null;
  score2: number | null;
  finishedAt: string | null;
  status: MatchStatus;
  error: string | null;
  myHighlights: number;
  myTags: string[];
}

export interface Highlight {
  id: number;
  matchId: number;
  mapName: string | null;
  steamId: string;
  playerName: string | null;
  round: number;
  type: HighlightType;
  label: string;
  title: string;
  detail: string | null;
  score: number;
  killCount: number;
  seconds: number;
}

export interface Render {
  id: string;
  kind: "CLIP" | "FRAGMOVIE";
  title: string | null;
  status: RenderStatus;
  progress: number;
  error: string | null;
  highlightIds: number[];
  videoUrl: string | null;
  thumbnailUrl: string | null;
  createdAt: string;
}

/** Sent as "options" with a render request; the render worker reads it. */
export interface RenderOptions {
  format: "16:9" | "9:16";
  camera: "pov";
  killfeed: boolean;
  slowMotionLastKill: boolean;
  hideHud: boolean;
  /** Whose voice chat is heard: the recorded player's team, everyone, or nobody. */
  voice: "team" | "all" | "off";
  music?: string;
  style?: string;
  transition?: string;
}
