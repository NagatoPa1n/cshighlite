import en from "./i18n/en";
import ru from "./i18n/ru";
import uz from "./i18n/uz";
import type { AdminPaymentOrder, AdminStats, CutRequest, Highlight, Match, Me, Notification, PaymentConfig, PaymentOrder, Render, RenderOptions, Replay, TelegramLink } from "./types";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const signInUrl =
  `${process.env.NEXT_PUBLIC_BACKEND_URL ?? "https://localhost:8080"}/oauth2/authorization/faceit`;

/** Texts in the language the page is shown in (the root layout and the switcher keep <html lang> current). */
function texts() {
  const lang = typeof document === "undefined" ? "en" : document.documentElement.lang;
  return ({ en, ru, uz } as Record<string, typeof en>)[lang]?.api ?? en.api;
}

function defaultMessage(status: number): string {
  const t = texts();
  switch (status) {
    case 0: return t.offline;
    case 401: return t.signIn;
    case 402: return t.pro;
    case 404: return t.notFound;
    case 429: return t.limit;
    default: return t.generic(status);
  }
}

function messageFrom(status: number, body: string): string {
  try {
    const json = JSON.parse(body);
    if (json.message && json.message !== "No message available") return json.message;
  } catch {
    // not JSON
  }
  return defaultMessage(status);
}

// POST/PATCH need the CSRF token from /api/csrf in the X-XSRF-TOKEN header.
let csrfPromise: Promise<string> | null = null;

function csrfToken(): Promise<string> {
  if (!csrfPromise) {
    csrfPromise = fetch("/api/csrf", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new ApiError(r.status, defaultMessage(r.status));
        return (await r.json()).token as string;
      })
      .catch((e) => {
        csrfPromise = null;
        throw e;
      });
  }
  return csrfPromise;
}

async function request<T>(path: string, opts: { method?: string; json?: unknown } = {}): Promise<T> {
  const method = opts.method ?? "GET";
  const send = async () => {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (opts.json !== undefined) headers["Content-Type"] = "application/json";
    if (method !== "GET") headers["X-XSRF-TOKEN"] = await csrfToken();
    return fetch(`/api${path}`, {
      method,
      headers,
      body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined,
      cache: "no-store",
    });
  };

  let res: Response;
  try {
    res = await send();
    // A stale CSRF token (e.g. after signing in again) gets a 403: fetch a fresh one and retry once.
    if (res.status === 403 && method !== "GET") {
      csrfPromise = null;
      res = await send();
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, defaultMessage(0));
  }

  const body = await res.text();
  if (!res.ok) throw new ApiError(res.status, messageFrom(res.status, body));
  return (body ? JSON.parse(body) : undefined) as T;
}

/** Uploads a demo with progress (fetch can't report upload progress). */
export async function uploadDemo(file: File, onProgress: (percent: number) => void): Promise<{ matchId: number }> {
  const token = await csrfToken();
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/matches/upload");
    xhr.setRequestHeader("X-XSRF-TOKEN", token);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded * 100) / e.total));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText));
      else reject(new ApiError(xhr.status, messageFrom(xhr.status, xhr.responseText)));
    };
    xhr.onerror = () => reject(new ApiError(0, texts().uploadFailed));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

export const api = {
  me: () => request<Me>("/me"),
  updateMe: (changes: { autoImport?: boolean }) => request<Me>("/me", { method: "PATCH", json: changes }),
  logout: async () => {
    await request<void>("/logout", { method: "POST" });
    csrfPromise = null;
  },

  matches: () => request<Match[]>("/matches?limit=50"),
  match: (id: string | number) => request<Match>(`/matches/${id}`),
  replay: (id: string | number) => request<Replay>(`/matches/${id}/replay`),
  /** Saves a clip cut in the 2D replay as a highlight; render it with renderClips. */
  createCut: (id: string | number, cut: CutRequest) =>
    request<Highlight>(`/matches/${id}/cuts`, { method: "POST", json: cut }),
  matchHighlights: (id: string | number, mine: boolean) =>
    request<Highlight[]>(`/matches/${id}/highlights?mine=${mine}`),
  sync: () => request<{ status: string }>("/matches/sync", { method: "POST" }),
  reparse: () => request<{ queued: number }>("/matches/reparse", { method: "POST" }),
  bestHighlights: () => request<Highlight[]>("/highlights?limit=100"),

  renderClips: (highlightIds: number[], options: RenderOptions) =>
    request<Render[]>("/renders/clips", { method: "POST", json: { highlightIds, options } }),
  renderFragmovie: (highlightIds: number[], title: string, options: RenderOptions) =>
    request<Render>("/renders/fragmovie", { method: "POST", json: { highlightIds, title, options } }),
  render: (id: string) => request<Render>(`/renders/${id}`),
  deleteRender: (id: string) => request<void>(`/renders/${id}`, { method: "DELETE" }),
  renders: () => request<Render[]>("/renders"),
  clips: () => request<Render[]>("/clips"),

  paymentConfig: () => request<PaymentConfig>("/payments/config"),
  /** Creates a Pro order and returns the Payme page to open. */
  checkout: (months: number, lang: string, provider: "payme" | "click" = "payme") =>
    request<{ orderId: number; url: string | null; provider: string; code: string }>("/payments/checkout",
      { method: "POST", json: { provider, months, lang } }),
  paymentOrder: (id: string | number) => request<PaymentOrder>(`/payments/orders/${id}`),
  /** Click: "I've paid" (the owner then checks it by hand). */
  claimPaid: (id: string | number) => request<PaymentOrder>(`/payments/orders/${id}/paid`, { method: "POST" }),
  /** The user's Click payment still being checked, or undefined. */
  waitingOrder: () => request<PaymentOrder | undefined>("/payments/orders/waiting"),
  adminPayments: () => request<AdminPaymentOrder[]>("/admin/payments"),
  /** The bell: the player's newest notifications, newest first. */
  notifications: () => request<Notification[]>("/notifications"),
  notificationsSeen: (upTo: number) => request<void>("/notifications/seen", { method: "POST", json: { upTo } }),
  telegramLink: () => request<TelegramLink>("/telegram/link"),
  /** Inside the Telegram Mini App: connects this account to the Telegram user who opened it (signed by Telegram). */
  telegramMiniApp: (initData: string) => request<TelegramLink>("/telegram/miniapp", { method: "POST", json: { initData } }),
  telegramUnlink: () => request<TelegramLink>("/telegram/link", { method: "DELETE" }),
  adminStats: (days = 30) => request<AdminStats>(`/admin/stats?days=${days}`),
  adminConfirm: (id: number) => request<AdminPaymentOrder>(`/admin/payments/${id}/confirm`, { method: "POST" }),
  adminReject: (id: number) => request<AdminPaymentOrder>(`/admin/payments/${id}/reject`, { method: "POST" }),
};
