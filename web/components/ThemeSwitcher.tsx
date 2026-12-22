"use client";

import { useSyncExternalStore } from "react";
import { useI18n } from "@/lib/i18n";
import { DEFAULT_THEME, TG_THEME_COOKIE, THEME_BG, THEME_COOKIE, themeFrom, type Theme } from "@/lib/theme";

/** The mode lives on <html data-theme>, so every switch on the page (and TelegramMiniApp) follows it. */
export function currentTheme(): Theme {
  return themeFrom(document.documentElement.dataset.theme);
}

export function onThemeChange(callback: () => void): () => void {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/**
 * A click on the switch. In the Mini App, picking the mode Telegram is in means "follow Telegram" again,
 * so the saved choice is removed; picking the other one is remembered.
 */
function setTheme(theme: Theme) {
  const follow = document.documentElement.dataset.tgTheme === theme;
  document.cookie = `${THEME_COOKIE}=${follow ? "" : theme}; path=/; max-age=${follow ? 0 : 31536000}; samesite=lax`;
  show(theme);
}

/** Telegram told us its mode (on opening, or because the person just changed it). */
export function followTelegramTheme(theme: Theme) {
  document.documentElement.dataset.tgTheme = theme;
  document.cookie = `${TG_THEME_COOKIE}=${theme}; path=/; samesite=lax`;
  const picked = document.cookie.split("; ").some((c) => c.startsWith(`${THEME_COOKIE}=`));
  if (!picked && currentTheme() !== theme) show(theme);
}

function show(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_BG[theme]);
}

/** Moon / sun buttons. */
export default function ThemeSwitcher() {
  const { t } = useI18n();
  const theme = useSyncExternalStore(onThemeChange, currentTheme, () => DEFAULT_THEME);
  return (
    <div className="theme-switch" role="group" aria-label={t.common.theme}>
      <button type="button" className="to-dark" aria-pressed={theme === "dark"} title={t.common.themeDark}
              aria-label={t.common.themeDark} onClick={() => setTheme("dark")}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z" />
        </svg>
      </button>
      <button type="button" className="to-light" aria-pressed={theme === "light"} title={t.common.themeLight}
              aria-label={t.common.themeLight} onClick={() => setTheme("light")}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
        </svg>
      </button>
    </div>
  );
}
