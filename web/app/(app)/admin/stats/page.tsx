"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { AdminStats } from "@/lib/types";

const SOURCE_NAMES: Record<string, string> = {
  instagram: "Instagram", google: "Google", telegram: "Telegram", tiktok: "TikTok", youtube: "YouTube",
  faceit: "FACEIT", github: "GitHub", yandex: "Yandex", facebook: "Facebook", twitch: "Twitch",
  discord: "Discord", vk: "VK", other: "Other",
};
const SOURCE_COLORS: Record<string, string> = {
  instagram: "#e1306c", google: "#4285f4", telegram: "#2aabee", tiktok: "#25f4ee", youtube: "#ff0033",
  faceit: "#ff5500", direct: "#8a8a8a",
};

/** The owner's page: visitors per day, where they came from, sign-ups and videos made. */
export default function AdminStatsPage() {
  const { t } = useI18n();
  const { me } = useMe();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me.admin) return;
    const load = () => api.adminStats(30).then(setStats).catch((e) => setError(e.message));
    load();
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [me.admin]);

  if (!me.admin) {
    return (
      <div className="pro-page">
        <section className="pro-card pro-result">
          <h1>403</h1>
          <Link href="/" className="btn btn-ghost">{t.pro.backToPro}</Link>
        </section>
      </div>
    );
  }

  const maxDay = Math.max(1, ...(stats?.days ?? []).map((d) => d.visitors));
  const totalSources = Math.max(1, (stats?.sources ?? []).reduce((s, x) => s + x.count, 0));
  const name = (s: string) => (s === "direct" ? t.pro.statsDirect : SOURCE_NAMES[s] ?? s);

  return (
    <div className="pro-page admin-page stats-page">
      <div className="page-head">
        <div>
          <h1>{t.pro.statsTitle}</h1>
          <p className="muted">{t.pro.statsSub}</p>
        </div>
      </div>
      {error && <div className="alert alert-bad">{error}</div>}
      {!stats ? (
        <div className="spinner" />
      ) : (
        <>
          <div className="stats-cards">
            {([[t.pro.statsToday, stats.today], [t.pro.statsWeek, stats.week], [t.pro.statsMonth, stats.month]] as const).map(([label, p]) => (
              <div className="stats-card" key={label}>
                <span className="muted small">{label}</span>
                <b>{p.visitors}</b>
                <span className="muted small">{t.pro.statsVisitors} · {t.pro.statsViews(p.views)}</span>
              </div>
            ))}
          </div>

          <div className="stats-cards stats-cards-4">
            <div className="stats-card"><span className="muted small">{t.pro.statsUsers}</span><b>{stats.usersTotal}</b></div>
            <div className="stats-card"><span className="muted small">{t.pro.statsPro}</span><b>{stats.proUsers}</b></div>
            <div className="stats-card"><span className="muted small">{t.pro.statsRenders}</span><b>{stats.rendersTotal}</b></div>
            <div className="stats-card"><span className="muted small">{t.pro.statsSignups} · 30</span><b>{stats.days.reduce((s, d) => s + d.signups, 0)}</b></div>
          </div>

          <h2 className="admin-h">{t.pro.statsDaily}</h2>
          <div className="stats-chart" role="img" aria-label={t.pro.statsDaily}>
            {stats.days.map((d) => (
              <div className="stats-bar" key={d.day} title={`${d.day}: ${d.visitors} · ${t.pro.statsSignups} ${d.signups} · ${t.pro.statsRenders} ${d.renders}`}>
                <span className="stats-bar-n">{d.visitors || ""}</span>
                <i style={{ height: `${(d.visitors / maxDay) * 100}%` }} />
                {d.signups > 0 && <em className="stats-dot" title={`${t.pro.statsSignups}: ${d.signups}`}>{d.signups}</em>}
                <span className="stats-bar-day">{d.day.slice(8)}</span>
              </div>
            ))}
          </div>

          <div className="stats-cols">
            <div>
              <h2 className="admin-h">{t.pro.statsSources}</h2>
              {stats.sources.length === 0 ? <p className="muted">{t.pro.statsNone}</p> : (
                <ul className="stats-list">
                  {stats.sources.map((s) => (
                    <li key={s.name}>
                      <span className="stats-src"><i style={{ background: SOURCE_COLORS[s.name] ?? "#ff5a00" }} />{name(s.name)}</span>
                      <span className="stats-meter"><i style={{ width: `${(s.count / totalSources) * 100}%`, background: SOURCE_COLORS[s.name] ?? "#ff5a00" }} /></span>
                      <b>{s.count}</b>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h2 className="admin-h">{t.pro.statsPages}</h2>
              {stats.pages.length === 0 ? <p className="muted">{t.pro.statsNone}</p> : (
                <ul className="stats-list">
                  {stats.pages.map((p) => (
                    <li key={p.name}><span className="stats-path">{p.name}</span><b>{p.count}</b></li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <p className="muted small stats-tip">{t.pro.statsTip}</p>
        </>
      )}
    </div>
  );
}
