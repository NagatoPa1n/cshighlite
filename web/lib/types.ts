// JSON shapes returned by the backend (see backend/.../web/Dtos.java).

export type MatchStatus = "NEW" | "DOWNLOADING" | "PARSING" | "READY" | "NO_DEMO" | "FAILED";
/** CUSTOM: cut by hand in the 2D replay. */
export type HighlightType = "ACE" | "FOUR_K" | "THREE_K" | "CLUTCH" | "ENTRY" | "SPECIAL" | "CUSTOM";
export type RenderStatus = "QUEUED" | "RECORDING" | "ENCODING" | "DONE" | "FAILED";

export interface Me {
  id: number;
  nickname: string;
  avatarUrl: string | null;
  steamId: string | null;
  plan: "FREE" | "PRO";
  autoImport: boolean;
  lastSyncedAt: string | null;
  /** End of paid Pro time; null when not Pro or Pro has no end date. */
  proUntil: string | null;
  /** May confirm Click payments (/admin/payments). */
  admin?: boolean;
}

export interface PaymentConfig {
  payme: boolean;
  click: boolean;
  /** true: people pay on Click's page and Pro turns on by itself. false: QR payment, confirmed by hand. */
  clickAuto: boolean;
  clickPayUrl: string | null;
  proMonthSom: number;
  proDays: number;
}

export interface PaymentOrder {
  id: number;
  /** WAITING: a Click payment the owner still has to check. */
  status: "NEW" | "WAITING" | "PAID" | "CANCELLED";
  provider: "PAYME" | "CLICK";
  code: string;
  months: number;
  amountSom: number;
  createdAt: string;
  claimedAt: string | null;
  paidAt: string | null;
  plan: "FREE" | "PRO";
  proUntil: string | null;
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
  /** A 2D replay exists (GET /api/matches/{id}/replay). */
  hasReplay: boolean;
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
  /** Same video, but the browser saves it instead of playing it. */
  downloadUrl: string | null;
  thumbnailUrl: string | null;
  createdAt: string;
}

/** A clip cut by hand in the 2D replay: whose eyes, which round, which ticks. */
export interface CutRequest {
  round: number;
  startTick: number;
  endTick: number;
  steamId: string;
  title?: string;
}

/**
 * 2D replay of a match, made by the demo parser (parser/replay.go). Positions are game units;
 * lib/maps.ts turns them into map-picture pixels.
 */
export interface Replay {
  v: number;
  map: string;
  tickRate: number;
  /** Ticks between two frames. */
  step: number;
  players: { steamId: string; name: string }[];
  /** Weapon names; frames hold an index into this list. */
  weapons: string[];
  rounds: ReplayRound[];
}

export interface ReplayRound {
  n: number;
  start: number;
  end: number;
  winner: "T" | "CT" | "";
  /** p: index into Replay.players. Frames list the players in this order. */
  players: { p: number; team: "T" | "CT"; money: number; slot?: number }[];
  /** One frame per `step` ticks: 6 numbers per player (x, y, yaw, hp, weapon, flags). */
  frames: number[][];
  /** a / v: attacker / victim player index (-1 = world). */
  kills: { tick: number; a: number; v: number; w: string; hs?: boolean; wb?: boolean }[];
  nades: { type: "smoke" | "molotov" | "flash" | "he"; start: number; end: number; x: number; y: number; by: number }[];
  bomb?: { plant: number; site: string; x: number; y: number; defused?: number; exploded?: number };
}

/** Sent as "options" with a render request; the render worker reads it. */
export interface RenderOptions {
  format: "16:9" | "9:16";
  /** Whose eyes: the player, each victim (enemy), or the player with a replay of each kill from the victim. */
  camera: "pov" | "enemy" | "killcam" | "replays";
  killfeed: boolean;
  /** Video size: HD 720p, Full HD 1080p or 2K 1440p. */
  quality: "hd" | "fhd" | "2k";
  fps: 60 | 90 | 120;
  /** Which kills play at half speed. */
  slowMotion: "last" | "all" | "off";
  hideHud: boolean;
  /** Whose voice chat is heard: the recorded player's team, everyone, or nobody. */
  voice: "team" | "all" | "off";
  /** Voice chat subtitles with player names: off, as spoken, or translated to English / Russian / Uzbek. */
  subtitles?: "off" | "original" | "en" | "ru" | "uz";
  music?: string;
  /** Look preset: "cinematic" | "hype" | "clean" | "noir" | "frost" | "sunset" | "rush" | "custom" (changed by hand). */
  style?: string;
  /** Between plays: "cut" | "flash" | "fade" | "whip" | "zoom" | "slide". */
  transition?: string;
  // Cinematic options (Highlite Reels and single clips); off when missing.
  /** "natural" | "punchy" | "teal-orange" | "warm" | "cold" | "bw" */
  grade?: string;
  /** Fast into each kill, hard slow motion on the shot. */
  speedRamp?: boolean;
  /** Records twice the frames and blends them: smoother, filmic motion (recording takes longer). */
  motionBlur?: boolean;
  /** Black bars top and bottom (2.39:1), landscape only. */
  letterbox?: boolean;
  /** Cuts between plays land on the music's beat. */
  beatSync?: boolean;
  /** Title card before the first play. */
  intro?: boolean;
  /** Player, play and map shown over the start of each play. */
  nameTags?: boolean;
  /** White flash and a short camera shake on every kill. */
  hitFx?: boolean;
  /** "1 KILL", "2 DOUBLE", ... "5 ACE" badge after each kill. */
  killCounter?: boolean;
}

/** A Click payment on the owner's check page. */
export interface AdminPaymentOrder {
  id: number;
  code: string;
  status: "NEW" | "WAITING" | "PAID" | "CANCELLED";
  amountSom: number;
  months: number;
  nickname: string;
  avatarUrl: string | null;
  createdAt: string;
  claimedAt: string | null;
  paidAt: string | null;
  cancelledAt: string | null;
  reviewedBy: string | null;
}

/** The owner's website numbers (/admin/stats). */
/** GET /api/notifications: a match with best moments. highlightId, label and round are the best one of `moments`. */
export interface Notification {
  id: number;
  matchId: number;
  mapName: string | null;
  highlightId: number;
  label: string;
  round: number;
  ace: boolean;
  moments: number;
  unread: boolean;
  createdAt: string;
}

/** GET /api/telegram/link: whether the bot is set up and this account gets its videos there. */
export interface TelegramLink {
  enabled: boolean;
  linked: boolean;
  username: string | null;
  bot: string;
  linkUrl: string | null;
}

export interface AdminStats {
  today: { views: number; visitors: number };
  week: { views: number; visitors: number };
  month: { views: number; visitors: number };
  days: { day: string; views: number; visitors: number; signups: number; renders: number }[];
  sources: { name: string; count: number }[];
  pages: { name: string; count: number }[];
  usersTotal: number;
  rendersTotal: number;
  proUsers: number;
}
