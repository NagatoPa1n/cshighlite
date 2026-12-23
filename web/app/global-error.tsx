"use client";

import { useEffect, useState } from "react";
import { THEME_BG, THEME_COOKIE, type Theme } from "@/lib/theme";

/**
 * Shown instead of Next.js's plain "This page couldn't load" when a page breaks.
 *
 * The usual reason is not a bug: the site was updated (or the internet dropped) while the page was open, and a file of the
 * next page could not be fetched. Then this waits until the site answers and reloads by itself, at most 3 times a minute.
 * Anything else shows a short message with a Reload button.
 * It replaces the whole page, also <html>, so it has its own small styles and texts.
 */
const TEXTS = {
  en: { wait: "One moment…", waitText: "The page will open again by itself.", title: "Something went wrong", text: "Reload the page. If it does not help, try again in a minute.", reload: "Reload", home: "Home page" },
  ru: { wait: "Секунду…", waitText: "Страница снова откроется сама.", title: "Что-то пошло не так", text: "Перезагрузите страницу. Если не поможет, попробуйте через минуту.", reload: "Перезагрузить", home: "Главная" },
  uz: { wait: "Bir soniya…", waitText: "Sahifa o‘zi qayta ochiladi.", title: "Xatolik yuz berdi", text: "Sahifani qayta yuklang. Yordam bermasa, bir daqiqadan keyin urinib ko‘ring.", reload: "Qayta yuklash", home: "Bosh sahifa" },
};

const MISSING_FILE = /ChunkLoadError|Failed to load chunk|Loading (CSS )?chunk|dynamically imported module|Importing a module script failed/i;
/** A translator or another extension changed the page under React: a reload repairs that too. */
const CHANGED_PAGE = /(removeChild|insertBefore).*(not a child|object can not be found)|The object can not be found here/i;
const KEY = "cshl_reloads";
const MAX_RELOADS = 3;

/** Counts this automatic reload. False: enough of them in the last minute, or it can't be counted. */
function mayReload(): boolean {
  try {
    const recent = (JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as number[]).filter((t) => Date.now() - t < 60_000);
    if (recent.length >= MAX_RELOADS) return false;
    sessionStorage.setItem(KEY, JSON.stringify([...recent, Date.now()]));
    return true;
  } catch {
    return false;
  }
}

function look(): { lang: keyof typeof TEXTS; theme: Theme } {
  if (typeof document === "undefined") return { lang: "en", theme: "dark" };
  const { lang, dataset } = document.documentElement;
  const picked = new RegExp(`(?:^|; )${THEME_COOKIE}=(dark|light)`).exec(document.cookie)?.[1] ?? dataset.theme;
  return { lang: lang === "ru" || lang === "uz" ? lang : "en", theme: picked === "light" ? "light" : "dark" };
}

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  const missing = [MISSING_FILE, CHANGED_PAGE].some((r) => r.test(`${error?.name} ${error?.message}`));
  const [waiting, setWaiting] = useState(missing);
  const [{ lang, theme }] = useState(look);
  const t = TEXTS[lang];

  useEffect(() => {
    if (!missing) return;
    let stopped = false;
    const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      if (!mayReload()) return setWaiting(false);
      // Reloading while the server restarts would only show an empty error page, so wait for an answer first (up to 2 minutes).
      for (let i = 0; i < 60 && !stopped; i++) {
        await pause(i ? 2000 : 800);
        const ok = await fetch("/signin", { method: "HEAD", cache: "no-store" }).then((r) => r.ok, () => false);
        if (ok && !stopped) return window.location.reload();
      }
      if (!stopped) setWaiting(false);
    })();
    return () => { stopped = true; };
  }, [missing]);

  const light = theme === "light";
  const button = { font: "inherit", fontWeight: 600, padding: "12px 22px", borderRadius: 8, textDecoration: "none", cursor: "pointer" };
  return (
    <html lang={lang} data-theme={theme}>
      <head>
        <title>CSHighlite</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: THEME_BG[theme], color: light ? "#141416" : "#f2f2f4", font: "16px/1.5 Inter, system-ui, sans-serif" }}>
        <main style={{ maxWidth: 380, padding: 24, textAlign: "center" }}>
          <p style={{ margin: "0 0 20px", fontWeight: 700, fontSize: 20 }}>CS<span style={{ color: light ? "#b33c00" : "#ff5a00" }}>Highlite</span></p>
          <h1 style={{ margin: "0 0 8px", fontSize: 26, lineHeight: 1.2 }}>{waiting ? t.wait : t.title}</h1>
          <p style={{ margin: "0 0 24px", color: light ? "#3a3a3e" : "#a6a6ae" }} role="status">{waiting ? t.waitText : t.text}</p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" onClick={() => window.location.reload()} style={{ ...button, border: 0, background: "#ff5a00", color: "#141416" }}>{t.reload}</button>
            {/* A full page load on purpose: the app around it is broken. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            {!waiting && <a href="/" style={{ ...button, border: `1px solid ${light ? "#8c8c8c" : "#36363d"}`, color: "inherit" }}>{t.home}</a>}
          </div>
        </main>
      </body>
    </html>
  );
}
