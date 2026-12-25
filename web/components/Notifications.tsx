"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { mapLabel, timeAgo } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Notification } from "@/lib/types";

const CHECK_EVERY_MS = 60_000;

/** The player's notifications, checked again every minute while the page is visible and when they come back to it. */
export function useNotifications(signedIn: boolean) {
  const [items, setItems] = useState<Notification[] | null>(null);
  const [seenTo, setSeenTo] = useState(0);

  const load = useCallback(() => {
    if (document.visibilityState !== "visible") return;
    // Not worth an error message: the bell stays as it is and the next check tries again.
    api.notifications().then(setItems).catch(() => {});
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    load();
    const timer = setInterval(load, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [signedIn, load]);

  const markSeen = useCallback(() => {
    const newest = items?.[0];
    if (!newest?.unread || newest.id <= seenTo) return;
    setSeenTo(newest.id);
    api.notificationsSeen(newest.id).catch(() => {});
  }, [items, seenTo]);

  const unread = items?.filter((n) => n.unread && n.id > seenTo) ?? [];
  return { items, unread: unread.length, newestUnread: unread[0]?.id ?? 0, markSeen };
}

export type NotificationsState = ReturnType<typeof useNotifications>;

export function BellIcon() {
  return (
    <svg className="bell-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9" /><path className="bell-clapper" d="M10.3 21a1.9 1.9 0 003.4 0" />
    </svg>
  );
}

/** Top bar button: rings when something new comes in. */
export function BellButton({ state, open, onClick }: { state: NotificationsState; open: boolean; onClick: () => void }) {
  const { t } = useI18n();
  const label = state.unread ? `${t.shell.notifications} · ${t.shell.notifNew(state.unread)}` : t.shell.notifications;
  return (
    // The key restarts the ring for each new one.
    <button key={state.newestUnread} type="button" className={state.unread ? "bell ring" : "bell"} title={label} aria-label={label}
            aria-expanded={open} aria-controls="notifications-sheet" onClick={onClick}>
      <BellIcon />
      {state.unread > 0 && <span className="bell-count" aria-hidden="true">{state.unread > 9 ? "9+" : state.unread}</span>}
    </button>
  );
}

/** The list: a dropdown on computers, a bottom sheet on phones (same frame as the account menu). */
export function NotificationsSheet({ state, onClose }: { state: NotificationsState; onClose: () => void }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const { items, markSeen } = state;
  const ref = useRef<HTMLDivElement>(null);

  // Open = read, also for what arrives while it's open. The rows keep their "new" look until the next check.
  useEffect(markSeen, [markSeen]);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div id="notifications-sheet" ref={ref} tabIndex={-1} className="sheet notif-sheet" role="dialog" aria-label={t.shell.notifications}
           onClick={(e) => e.stopPropagation()}>
        <b className="notif-title">{t.shell.notifications}</b>
        {items === null && <div className="spinner" aria-label={t.common.loading} />}
        {items?.length === 0 && (
          <div className="notif-empty">
            <BellIcon />
            <span className="muted small">{t.shell.notifEmpty}</span>
          </div>
        )}
        {!!items?.length && (
          <ul className="notif-list">
            {items.map((n) => {
              const path = `/matches/${n.matchId}`;
              const href = `${path}?pick=${n.highlightId}`;
              return (
                <li key={n.id}>
                  <Link href={href} className={n.unread ? "notif new" : "notif"}
                        onClick={(e) => {
                          onClose();
                          // Already in this match: load it again, so the moment gets selected.
                          if (pathname === path && !e.metaKey && !e.ctrlKey) {
                            e.preventDefault();
                            window.location.assign(href);
                          }
                        }}>
                    <span className={n.ace ? "notif-icon ace" : "notif-icon"} aria-hidden="true">
                      {n.ace ? "ACE" : (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 4 14h6l-1 8 9-12h-6z" /></svg>
                      )}
                    </span>
                    <span className="notif-text">
                      <b>{n.ace ? t.shell.notifAce : t.shell.notifMoment(n.label)}</b>
                      <span>
                        {mapLabel(n.mapName, t)} · {t.shell.notifRound(n.round)}
                        {n.moments > 1 && ` · ${t.shell.notifMore(n.moments - 1)}`}
                      </span>
                      <small>{timeAgo(n.createdAt, t)}</small>
                    </span>
                    {n.unread && <span className="notif-dot" aria-label={t.shell.notifNew(1)} />}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
