"use client";

import { useEffect } from "react";
import { THEME_BG, themeFrom } from "@/lib/theme";
import { currentTheme, followDeviceTheme, followTelegramTheme, onThemeChange } from "./ThemeSwitcher";

/**
 * When the site is opened as the @CSHighliteBot Mini App, Telegram puts #tgWebAppData=... in the address.
 * Only then is Telegram's script loaded: it tells Telegram the page is ready, opens it full height,
 * and keeps the signed data (initData) for this tab, so AppShell can connect the account once signed in.
 */
export const TG_INIT_KEY = "cshl_tg_init";
export const TG_INIT_EVENT = "cshl-tg-init";

type TelegramWebApp = { initData: string; colorScheme?: string; onEvent?: (e: string, f: () => void) => void; offEvent?: (e: string, f: () => void) => void; ready: () => void; expand: () => void; setHeaderColor?: (c: string) => void; setBackgroundColor?: (c: string) => void };
declare global {
  interface Window { Telegram?: { WebApp?: TelegramWebApp } }
}

export function telegramInitData(): string | null {
  try {
    return sessionStorage.getItem(TG_INIT_KEY);
  } catch {
    return null;
  }
}

export default function TelegramMiniApp() {
  useEffect(() => {
    let inTelegram = /tgWebApp/.test(window.location.hash);
    try {
      if (inTelegram) sessionStorage.setItem("cshl_in_tg", "1");
      else inTelegram = sessionStorage.getItem("cshl_in_tg") === "1";
    } catch {
      /* private mode: only the first page counts */
    }
    if (!inTelegram) return followDeviceTheme();
    document.documentElement.dataset.tg = "1";
    const paint = () => {
      const app = window.Telegram?.WebApp;
      app?.setHeaderColor?.(THEME_BG[currentTheme()]);
      app?.setBackgroundColor?.(THEME_BG[currentTheme()]);
    };
    const unwatch = onThemeChange(paint);
    // The page follows Telegram's dark / light mode, also when it is changed while the Mini App is open.
    const follow = () => {
      const scheme = window.Telegram?.WebApp?.colorScheme;
      if (scheme) followTelegramTheme(themeFrom(scheme));
    };
    const stopWatching = () => {
      unwatch();
      window.Telegram?.WebApp?.offEvent?.("themeChanged", follow);
    };
    const start = () => {
      const app = window.Telegram?.WebApp;
      if (!app) return;
      app.ready();
      app.expand();
      follow();
      app.onEvent?.("themeChanged", follow);
      paint();
      if (app.initData) {
        try {
          sessionStorage.setItem(TG_INIT_KEY, app.initData);
          window.dispatchEvent(new Event(TG_INIT_EVENT));
        } catch {
          /* ignore */
        }
      }
    };
    if (window.Telegram?.WebApp) {
      start();
      return stopWatching;
    }
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-web-app.js";
    script.async = true;
    script.onload = start;
    document.head.appendChild(script);
    return stopWatching;
  }, []);
  return null;
}
