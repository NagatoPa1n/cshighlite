"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { longDate, timeAgo } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useSlidePill, useSlidePillsIn } from "@/lib/useSlidePill";
import type { Me, TelegramLink } from "@/lib/types";
import LanguageSwitcher from "./LanguageSwitcher";
import { LogoMark } from "./Logo";
import { BellButton, BellIcon, NotificationsSheet, useNotifications } from "./Notifications";
import ThemeSwitcher from "./ThemeSwitcher";
import { TG_INIT_EVENT, telegramInitData } from "./TelegramMiniApp";

interface MeContextValue {
  me: Me;
  setMe: (me: Me) => void;
}

const MeContext = createContext<MeContextValue | null>(null);

export function useMe(): MeContextValue {
  const value = useContext(MeContext);
  if (!value) throw new Error("useMe must be used inside AppShell");
  return value;
}

const NAV = [
  { href: "/matches", key: "matches", icon: <path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z" /> },
  {
    href: "/clips",
    key: "clips",
    icon: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M10 9l5 3-5 3z" /></>,
  },
  {
    href: "/fragmovie",
    key: "reel",
    icon: <><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M2 9h20M7 4v5M12 4v5M17 4v5" /></>,
  },
] as const;

/** Frame for signed-in pages: icon sidebar + top bar. Loads the player, sends signed-out visitors to /signin. */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useI18n();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const closeBell = useCallback(() => setBellOpen(false), []);
  const notifications = useNotifications(Boolean(me));
  const sideRef = useRef<HTMLElement>(null);
  const tabRef = useRef<HTMLElement>(null);
  useSlidePill(sideRef, ".side-link.active", Boolean(me));
  useSlidePill(tabRef, ".tab.active", Boolean(me));
  // Option bars and filters on every page (format, camera, FPS, voice, all/highlights…) move the same way.
  const mainRef = useRef<HTMLElement>(null);
  useSlidePillsIn(mainRef, ".segmented, .chips, .rp-speeds", "button.on", Boolean(me));
  useTelegramMiniAppLink(Boolean(me));

  // Close the account sheet and the notifications when the page changes.
  useEffect(() => {
    setAccountOpen(false);
    setBellOpen(false);
  }, [pathname]);

  useEffect(() => {
    api.me().then(setMe).catch((e) => {
      if (e instanceof ApiError && e.status === 401) router.replace("/signin");
      else setError(e.message);
    });
  }, [router]);

  const [rescanning, setRescanning] = useState(false);
  const [sheetNote, setSheetNote] = useState<string | null>(null);

  async function toggleAutoImport(autoImport: boolean) {
    try {
      setMe(await api.updateMe({ autoImport }));
    } catch (e) {
      setSheetNote((e as Error).message);
    }
  }

  // Re-scan lives in the account menu; the Matches page listens for the event and reloads its list.
  async function rescan() {
    if (!window.confirm(t.matches.rescanConfirm)) return;
    setRescanning(true);
    try {
      const { queued } = await api.reparse();
      setSheetNote(queued ? t.matches.rescanQueued(queued) : t.matches.noDemos);
      window.dispatchEvent(new Event("cshighlite:rescan"));
    } catch (e) {
      setSheetNote((e as Error).message);
    } finally {
      setRescanning(false);
    }
  }

  async function signOut() {
    setSigningOut(true);
    try {
      await api.logout();
    } finally {
      router.replace("/");
    }
  }

  if (error) {
    return (
      <div className="center-screen">
        <div className="card narrow">
          <h2>{t.shell.cantLoad}</h2>
          <p className="muted">{error}</p>
          <button className="btn" onClick={() => location.reload()}>{t.common.tryAgain}</button>
        </div>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="center-screen">
        <div className="spinner" aria-label={t.common.loading} />
      </div>
    );
  }

  const isActive = (href: string) =>
    pathname.startsWith(href) || (href === "/clips" && pathname.startsWith("/renders"));

  const avatar = me.avatarUrl ? (
    <img className="avatar" src={me.avatarUrl} alt="" />
  ) : (
    <span className="avatar avatar-fallback">{me.nickname.charAt(0).toUpperCase()}</span>
  );

  return (
    <MeContext.Provider value={{ me, setMe }}>
      <div className="app">
        <nav ref={sideRef} className="sidebar" aria-label={t.common.main}>
          <Link href="/matches" className="sidebar-logo" aria-label={t.common.home}><LogoMark /></Link>
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={isActive(item.href) ? "side-link active" : "side-link"}
              aria-current={isActive(item.href) ? "page" : undefined}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" strokeWidth="2" aria-hidden="true">
                {item.icon}
              </svg>
              {t.nav[item.key]}
            </Link>
          ))}
        </nav>

        <div className="app-main">
          <header className="app-topbar">
            <span className="sync-status">
              <span className={me.autoImport ? "sync-dot" : "sync-dot off"} aria-hidden="true" />
              {me.autoImport ? t.shell.autoImportOn : t.shell.autoImportOff}
              {me.lastSyncedAt ? t.shell.synced(timeAgo(me.lastSyncedAt, t)) : t.shell.notSynced}
            </span>
            <div className="user">
              <ThemeSwitcher />
              <LanguageSwitcher />
              <BellButton state={notifications} open={bellOpen} onClick={() => { setAccountOpen(false); setBellOpen((v) => !v); }} />
              <button type="button" className="user-chip" aria-expanded={accountOpen} aria-controls="account-sheet"
                      onClick={() => { setBellOpen(false); setAccountOpen((v) => !v); }}>
                {avatar}
                <span className="user-name">{me.nickname}</span>
                {me.plan === "PRO" && <span className="plan">PRO</span>}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
              </button>
            </div>
          </header>
          <main ref={mainRef} className="page">{children}</main>
        </div>

        {/* Phones: floating bottom tab bar (Liquid Glass on iPhone, One UI on Android). */}
        <nav ref={tabRef} className="tabbar" aria-label={t.common.main}>
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={isActive(item.href) ? "tab active" : "tab"}
              aria-current={isActive(item.href) ? "page" : undefined}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" strokeWidth="2" aria-hidden="true">
                {item.icon}
              </svg>
              {item.key === "reel" ? t.nav.reelShort : t.nav[item.key]}
            </Link>
          ))}
          <button
            type="button"
            className={accountOpen || bellOpen ? "tab active" : "tab"}
            aria-expanded={accountOpen}
            aria-controls="account-sheet"
            onClick={() => { setBellOpen(false); setAccountOpen((v) => !v); }}
          >
            {notifications.unread > 0 && <span className="tab-dot" aria-label={t.shell.notifNew(notifications.unread)} />}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0116 0" />
            </svg>
            {t.nav.account}
          </button>
        </nav>

        {bellOpen && <NotificationsSheet state={notifications} onClose={closeBell} />}
        {accountOpen && (
          <div className="sheet-backdrop" onClick={() => setAccountOpen(false)}>
            <div id="account-sheet" className="sheet" role="dialog" aria-label={t.nav.account} onClick={(e) => e.stopPropagation()}>
              <div className="sheet-user">
                {avatar}
                <span className="sheet-user-text">
                  <b>{me.nickname}</b>
                  <span className="muted small">
                    {me.autoImport ? t.shell.autoImportOn : t.shell.autoImportOff}
                    {me.lastSyncedAt ? t.shell.synced(timeAgo(me.lastSyncedAt, t)) : t.shell.notSynced}
                  </span>
                </span>
                {me.plan === "PRO" && <span className="plan">PRO</span>}
              </div>
              {/* Phones: there is no top bar, so the bell is here */}
              <button type="button" className="btn btn-ghost btn-block sheet-bell" onClick={() => { setAccountOpen(false); setBellOpen(true); }}>
                <BellIcon />
                {t.shell.notifications}
                {notifications.unread > 0 && <span className="bell-count">{notifications.unread > 9 ? "9+" : notifications.unread}</span>}
              </button>
              <Link href="/pro" className={me.plan === "PRO" ? "btn btn-ghost btn-block sheet-pro" : "btn btn-block sheet-pro"}
                    onClick={() => setAccountOpen(false)}>
                {me.plan === "PRO"
                  ? (me.proUntil ? t.pro.menuActive(longDate(me.proUntil, t)) : t.pro.activeForever)
                  : t.pro.goPro}
              </Link>
              {me.admin && (
                <Link href="/admin/stats" className="btn btn-ghost btn-block" onClick={() => setAccountOpen(false)}>
                  {t.pro.statsMenu}
                </Link>
              )}
              {me.admin && (
                <Link href="/admin/payments" className="btn btn-ghost btn-block" onClick={() => setAccountOpen(false)}>
                  {t.pro.adminMenu}
                </Link>
              )}
              <label className="toggle switch sheet-switch" title={t.matches.autoImportTitle}>
                <input type="checkbox" role="switch" checked={me.autoImport} onChange={(e) => toggleAutoImport(e.target.checked)} />
                <span>{t.matches.autoImport} <small>{t.matches.autoImportTitle}</small></span>
              </label>
              <button className="btn btn-ghost btn-block" onClick={rescan} disabled={rescanning} title={t.matches.rescanTitle}>
                {rescanning ? t.matches.rescanning : t.matches.rescan}
              </button>
              {sheetNote && <p className="muted small sheet-note">{sheetNote}</p>}
              {/* Sunday case link: hidden until the new design is ready */}
              <div className="sheet-row">
                <span className="field-label">{t.common.language}</span>
                <LanguageSwitcher />
              </div>
              <div className="sheet-row">
                <span className="field-label">{t.common.theme}</span>
                <ThemeSwitcher />
              </div>
              <TelegramRow />
              <a href="https://www.instagram.com/cshighliteuz/" target="_blank" rel="noopener me" className="btn btn-ghost btn-block sheet-ig">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" /></svg>
                Instagram @cshighliteuz
              </a>
              <button className="btn btn-ghost btn-block" onClick={signOut} disabled={signingOut}>
                {t.shell.signOut}
              </button>
            </div>
          </div>
        )}
      </div>
    </MeContext.Provider>
  );
}

/** Account sheet row: connect @CSHighliteBot so finished videos come to Telegram, or show that it is connected. */
function TelegramRow() {
  const { t } = useI18n();
  const [info, setInfo] = useState<TelegramLink | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () => api.telegramLink().then((i) => alive && setInfo(i)).catch(() => {});
    load();
    // Back from Telegram after pressing Start: show the new state.
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      alive = false;
      window.removeEventListener("focus", onFocus);
    };
  }, []);
  if (!info?.enabled) return null;
  const icon = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M21.9 4.3 18.7 19.4c-.2 1.1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.3-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6.2 13.1 1.4 11.6c-1-.3-1.1-1 .2-1.5L20.6 2.8c.9-.3 1.6.2 1.3 1.5z" />
    </svg>
  );
  if (info.linked) {
    return (
      <div className="sheet-tg">
        <span className="sheet-tg-text">
          {icon}
          <span>
            <b>{t.shell.tgLinked} ✓</b>
            <small className="muted">{info.username ? `@${info.username} · ` : ""}{t.shell.tgLinkedHint}</small>
          </span>
        </span>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                onClick={() => { setBusy(true); api.telegramUnlink().then(setInfo).catch(() => {}).finally(() => setBusy(false)); }}>
          {t.shell.tgUnlink}
        </button>
      </div>
    );
  }
  return (
    <a href={info.linkUrl ?? `https://t.me/${info.bot}`} target="_blank" rel="noopener" className="btn btn-ghost btn-block sheet-ig"
       title={t.shell.tgConnectHint(info.bot)}>
      {icon}
      {t.shell.tgConnect}
    </a>
  );
}

/** Opened as the Telegram Mini App: connect this account to that Telegram user once, right after sign-in. */
function useTelegramMiniAppLink(signedIn: boolean) {
  useEffect(() => {
    if (!signedIn) return;
    const link = () => {
      const initData = telegramInitData();
      if (!initData) return;
      try {
        if (sessionStorage.getItem("cshl_tg_linked") === "1") return;
        sessionStorage.setItem("cshl_tg_linked", "1");
      } catch {
        return;
      }
      api.telegramMiniApp(initData).catch(() => {});
    };
    link();
    // Telegram's script can finish loading after the account did.
    window.addEventListener(TG_INIT_EVENT, link);
    return () => window.removeEventListener(TG_INIT_EVENT, link);
  }, [signedIn]);
}
