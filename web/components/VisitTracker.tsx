"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Counts website visits on our own server (POST /api/stats/visit): no cookies, no outside analytics.
 * Where the visit came from is worked out once per browser tab (?utm_source=, else the page that sent
 * the visitor, else the in-app browser) and kept for the tab's later pages.
 */
const KEY = "cshl_source";

const FROM_HOST: [RegExp, string][] = [
  [/instagram\.com$|(^|\.)ig\.me$/, "instagram"],
  [/(^|\.)google\./, "google"],
  [/(^|\.)t\.me$|telegram\.(org|me)$/, "telegram"],
  [/tiktok\.com$/, "tiktok"],
  [/youtube\.com$|youtu\.be$/, "youtube"],
  [/faceit\.com$/, "faceit"],
  [/github\.(com|io)$/, "github"],
  [/yandex\./, "yandex"],
  [/facebook\.com$|fb\.com$|fb\.me$/, "facebook"],
  [/twitch\.tv$/, "twitch"],
  [/discord(app)?\.(com|gg)$/, "discord"],
  [/(^|\.)vk\.(com|ru)$/, "vk"],
];

function sourceOf(): string {
  const utm = new URLSearchParams(window.location.search).get("utm_source")?.toLowerCase().trim();
  if (utm) {
    if (utm === "ig") return "instagram";
    if (utm === "tg") return "telegram";
    return utm.replace(/[^a-z]/g, "").slice(0, 20) || "other";
  }
  const ua = navigator.userAgent;
  if (/Instagram/i.test(ua)) return "instagram"; // Instagram's own browser often sends no referrer
  if (/FBAN|FBAV/i.test(ua)) return "facebook";
  if (/Telegram/i.test(ua)) return "telegram";
  let host = "";
  try {
    host = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : "";
  } catch {
    host = "";
  }
  if (!host || host === window.location.hostname || host.endsWith("cshighlite.uz")) return "direct";
  for (const [re, name] of FROM_HOST) if (re.test(host)) return name;
  return "other";
}

export default function VisitTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname || /^(localhost|127\.)/.test(window.location.hostname)) return;
    let source: string | null = null;
    let landing = false;
    try {
      source = sessionStorage.getItem(KEY);
      if (!source) {
        source = sourceOf();
        landing = true;
        sessionStorage.setItem(KEY, source);
      }
    } catch {
      source = sourceOf();
      landing = true;
    }
    fetch("/api/stats/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathname, source, landing }),
      credentials: "include",
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);
  return null;
}
