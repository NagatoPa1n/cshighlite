"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Me } from "@/lib/types";
import LanguageSwitcher from "./LanguageSwitcher";
import { LogoMark } from "./Logo";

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

  // Close the account sheet when the page changes.
  useEffect(() => setAccountOpen(false), [pathname]);

  useEffect(() => {
    api.me().then(setMe).catch((e) => {
      if (e instanceof ApiError && e.status === 401) router.replace("/signin");
      else setError(e.message);
    });
  }, [router]);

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
        <nav className="sidebar" aria-label={t.common.main}>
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
              <LanguageSwitcher />
              <span className="user-chip">
                {avatar}
                <span className="user-name">{me.nickname}</span>
                {me.plan === "PRO" && <span className="plan">PRO</span>}
              </span>
              <button className="btn btn-ghost btn-sm" onClick={signOut} disabled={signingOut}>
                {t.shell.signOut}
              </button>
            </div>
          </header>
          <main className="page">{children}</main>
        </div>

        {/* Phones: floating bottom tab bar (Liquid Glass on iPhone, One UI on Android). */}
        <nav className="tabbar" aria-label={t.common.main}>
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
            className={accountOpen ? "tab active" : "tab"}
            aria-expanded={accountOpen}
            aria-controls="account-sheet"
            onClick={() => setAccountOpen((v) => !v)}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0116 0" />
            </svg>
            {t.nav.account}
          </button>
        </nav>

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
              <div className="sheet-row">
                <span className="field-label">{t.common.language}</span>
                <LanguageSwitcher />
              </div>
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
