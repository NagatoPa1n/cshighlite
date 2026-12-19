"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { LogoMark } from "@/components/Logo";
import { useI18n } from "@/lib/i18n";

type Tier = "gold" | "covert" | "classified" | "restricted" | "milspec";
type Kind = "knife" | "rifle" | "sniper" | "smg" | "pistol";

const TIER_COLOR: Record<Tier, string> = {
  gold: "#e4ae39",
  covert: "#eb4b4b",
  classified: "#d32ce6",
  restricted: "#8847ff",
  milspec: "#4b69ff",
};
const TIER_ORDER: Tier[] = ["gold", "covert", "classified", "restricted", "milspec"];

/**
 * Example prize list (prices in so'm, chance in %), best first. The average value is about
 * 1,680 so'm a case, so four Sundays cost about 27% of a 25,000 so'm Pro month.
 * Replace with the real list before launch.
 */
const SKINS: { tier: Tier; kind: Kind; gun: string; name: string; price: number; chance: number }[] = [
  { tier: "gold", kind: "knife", gun: "★ Gut Knife", name: "Safari Mesh", price: 850000, chance: 0.005 },
  { tier: "covert", kind: "rifle", gun: "M4A1-S", name: "Emphorosaur-S", price: 36000, chance: 0.12 },
  { tier: "covert", kind: "rifle", gun: "AK-47", name: "Elite Build", price: 22000, chance: 0.2 },
  { tier: "classified", kind: "sniper", gun: "AWP", name: "Acheron", price: 6000, chance: 1 },
  { tier: "classified", kind: "rifle", gun: "AK-47", name: "Wintergreen", price: 5500, chance: 1.4 },
  { tier: "restricted", kind: "rifle", gun: "FAMAS", name: "Yeti Camo", price: 2800, chance: 2.5 },
  { tier: "restricted", kind: "pistol", gun: "Zeus x27", name: "Earth Mandala", price: 2600, chance: 4 },
  { tier: "restricted", kind: "pistol", gun: "USP-S", name: "27", price: 2400, chance: 5 },
  { tier: "restricted", kind: "sniper", gun: "SSG 08", name: "Abyss", price: 2300, chance: 6.5 },
  { tier: "milspec", kind: "smg", gun: "PP-Bizon", name: "RMX", price: 1900, chance: 7.5 },
  { tier: "milspec", kind: "rifle", gun: "AK-47", name: "Olive Polycam", price: 1500, chance: 10 },
  { tier: "milspec", kind: "smg", gun: "MP7", name: "Astrolabe", price: 1450, chance: 10.5 },
  { tier: "milspec", kind: "rifle", gun: "SG 553", name: "Basket Halftone", price: 1100, chance: 14 },
  { tier: "milspec", kind: "smg", gun: "MAC-10", name: "Acid Hex", price: 1100, chance: 16 },
  { tier: "milspec", kind: "smg", gun: "MP9", name: "Bee-Tron", price: 900, chance: 21.275 },
];

/** Simple weapon silhouettes (no skin pictures yet). */
const SHAPES: Record<Kind, string> = {
  rifle: "M4 18h66l6-4h20l4 4h12v5h-12l-3 3H68l-7 11h-10l5-11H32l-5 7H15l4-7H4z M44 13h14v4H44z",
  sniper: "M2 19h86l4-3h14l3 3h11v4h-12l-3 2H72l-6 10h-9l4-10H36l-4 6H20l3-6H2z M36 11h30v6H36z",
  smg: "M16 16h58l4-3h12v8h-9l-3 3h-8l-4 12h-9l3-12H50l-3 9h-9l3-9H16z",
  pistol: "M30 12h56v9H68l-5 15H50l5-15H30z",
  knife: "M8 21C28 11 60 9 84 12l8 5-8 5H42l-5 7H22l4-7z",
};

const fmt = (n: number) => Math.round(n).toLocaleString("ru-RU").replace(/ /g, " ");
const pct = (n: number) => (n < 0.01 ? "<0.01" : String(Number(n.toFixed(2)))) + "%";

/** Next Sunday 00:00 in the viewer's time zone. */
function nextSunday(now: Date) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + (7 - d.getDay()));
  return d;
}

function Gun({ kind, color }: { kind: Kind; color: string }) {
  return (
    <svg className="skin-gun" viewBox="0 0 124 40" aria-hidden="true">
      <path d={SHAPES[kind]} fill={color} fillRule="evenodd" />
    </svg>
  );
}

export default function SundayCasePage() {
  const { t } = useI18n();
  const c = t.sundayCase;
  const [left, setLeft] = useState("");

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      if (now.getDay() === 0) return setLeft(c.today);
      const ms = nextSunday(now).getTime() - now.getTime();
      setLeft(c.left(Math.floor(ms / 864e5), Math.floor((ms % 864e5) / 36e5), Math.floor((ms % 36e5) / 6e4)));
    };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [c]);

  const average = SKINS.reduce((s, k) => s + (k.price * k.chance) / 100, 0);
  const byTier = TIER_ORDER.map((tier) => ({
    tier,
    chance: SKINS.filter((k) => k.tier === tier).reduce((s, k) => s + k.chance, 0),
  }));
  // The reel shows mostly common skins, like a real opening, with one rare one near the middle.
  const reel = useMemo(() => {
    const order = [14, 12, 10, 13, 9, 11, 8, 14, 13, 6, 12, 1, 10, 7, 14, 4, 11, 13, 5, 12, 9, 14, 0, 13, 10, 3, 12, 14, 2, 11];
    return [...order, ...order].map((i) => SKINS[i]);
  }, []);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{c.title}</h1>
          <p className="muted page-sub">{c.sub}</p>
        </div>
      </div>

      <section className="case-stage" aria-label={c.title}>
        <div className="case-top">
          <div className="case-art" aria-hidden="true">
            <span className="case-glow" />
            <div className="case-box">
              <span className="case-box-lid" />
              <LogoMark size={58} />
              <span className="case-box-name">SUNDAY CASE</span>
              <span className="case-box-sub">CSHIGHLITE · PRO</span>
            </div>
          </div>
          <div className="case-info">
            <span className="case-badge">{c.badge}</span>
            <h2>{c.heroTitle}</h2>
            <p className="muted">{c.heroText}</p>
            <div className="case-stats">
              <span><small>{c.skinsLabel}</small><b>{SKINS.length}</b></span>
              <span><small>{c.average}</small><b>~{fmt(average)} {c.som}</b></span>
              <span><small>{c.bestDrop}</small><b className="gold">{SKINS[0].gun}</b></span>
            </div>
            <div className="case-cta">
              <div className="case-timer">
                <small>{c.nextOpen}</small>
                <b>{left}</b>
              </div>
              <button type="button" className="btn btn-lg case-open" disabled title={t.common.soon}>
                {c.open} · {t.common.soon}
              </button>
            </div>
            <Link href="/#pricing" className="case-pro-link">{c.aboutPro}</Link>
          </div>
        </div>

        <div className="case-reel" aria-hidden="true">
          <span className="case-reel-marker" />
          <div className="case-reel-track">
            {reel.map((k, i) => (
              <div key={i} className="reel-item" style={{ ["--tier" as string]: TIER_COLOR[k.tier] }}>
                <Gun kind={k.kind} color="#e9e9ee" />
                <span>{k.gun}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="case-section-head">
        <h2 className="section-title">{c.inside}</h2>
        <p className="muted page-sub">{c.insideSub}</p>
      </div>

      <div className="case-odds">
        <div className="case-odds-bar" role="img" aria-label={c.oddsTitle}>
          {byTier.slice().reverse().map((b) => (
            <span key={b.tier} style={{ width: `${Math.max(b.chance, 0.6)}%`, background: TIER_COLOR[b.tier] }} />
          ))}
        </div>
        <ul className="case-odds-legend">
          {byTier.map((b) => (
            <li key={b.tier} style={{ ["--tier" as string]: TIER_COLOR[b.tier] }}>
              <i /> {c.tiers[b.tier]} <b>{pct(b.chance)}</b>
            </li>
          ))}
        </ul>
      </div>

      <ul className="skin-grid">
        {SKINS.map((k) => (
          <li key={k.gun + k.name} className={`skin-card tier-${k.tier}`} style={{ ["--tier" as string]: TIER_COLOR[k.tier] }}>
            <span className="skin-chance">{pct(k.chance)}</span>
            <div className="skin-pic">
              <Gun kind={k.kind} color="#f0f0f3" />
            </div>
            <div className="skin-text">
              <small>{k.gun}</small>
              <b>{k.name}</b>
            </div>
            <div className="skin-price">{fmt(k.price)} <small>{c.som}</small></div>
          </li>
        ))}
      </ul>
      <p className="muted small case-note">{c.examplesNote}</p>

      <h2 className="section-title">{c.howTitle}</h2>
      <ol className="case-steps">
        {c.steps.map((s: string, i: number) => (
          <li key={i}><b>{i + 1}</b><span>{s}</span></li>
        ))}
      </ol>
    </>
  );
}
