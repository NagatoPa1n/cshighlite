"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import Logo from "@/components/Logo";
import { api, signInUrl } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

export default function Home() {
  const { t } = useI18n();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    api.me().then(() => setSignedIn(true)).catch(() => setSignedIn(false));
  }, []);

  const cta = signedIn ? (
    <Link href="/matches" className="btn btn-lg">{t.common.goToMyMatches}</Link>
  ) : (
    <a href={signInUrl} className="btn btn-lg btn-faceit">{t.common.signInFaceit}</a>
  );

  const icons = [
    <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M10 9l5 3-5 3z" /></>,
    <><path d="M12 3l2.6 5.6L20 9.5l-4 3.9 1 5.6-5-2.7-5 2.7 1-5.6-4-3.9 5.4-.9z" /></>,
    <><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M2 9h20M7 4v5M12 4v5M17 4v5" /></>,
    <><circle cx="12" cy="12" r="9" /><path d="M8 12l3 3 5-6" /></>,
  ];

  return (
    <div className="landing">
      <div className="landing-hero">
        <div className="landing-wrap">
          <header className="landing-head">
            <Link href="/" aria-label={t.common.home}><Logo /></Link>
            <nav className="landing-nav" aria-label={t.common.main}>
              <a href="#how">{t.landing.how}</a>
              <a href="#features">{t.landing.features}</a>
            </nav>
            <div className="landing-head-right">
              <LanguageSwitcher />
              {signedIn ? (
                <Link href="/matches" className="btn btn-sm">{t.common.myMatches}</Link>
              ) : (
                <a href={signInUrl} className="btn btn-ghost btn-sm">{t.common.signInFaceit}</a>
              )}
            </div>
          </header>

          <section className="hero">
            <div className="hero-text">
              <span className="hero-pill">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />
                </svg>
                {t.landing.pill}
              </span>
              <h1>
                {t.landing.title1}<br />
                <span className="accent">{t.landing.title2}</span>
              </h1>
              <p className="lead">{t.landing.lead}</p>
              <div className="hero-actions">
                {cta}
                <a href="#how" className="btn btn-lg btn-ghost">{t.landing.how}</a>
              </div>
              <p className="hero-note">{t.landing.note}</p>
            </div>

            <div className="hero-visual" aria-label={t.landing.example}>
              <span className="hero-glow" aria-hidden="true" />
              <div className="hero-card">
                <div className="hero-card-pic">
                  <span className="tag tag-ace">ACE</span>
                  <span className="hero-feed" aria-hidden="true">
                    {["3", "4", "5"].map((n) => (
                      <span key={n} className="hero-kill"><b className="t">k1ller_uz</b> AK-47 <b className="ct">Enemy {n}</b></span>
                    ))}
                  </span>
                  <span className="hero-card-play" aria-hidden="true">
                    <svg width="26" height="26" viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="#fff" /></svg>
                  </span>
                </div>
                <div className="hero-card-body">
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <span className="level-ring" aria-label={t.landing.exampleLevel}>10</span>
                    <div>
                      <div style={{ color: "#fff", fontWeight: 600 }}>{t.landing.exampleTitle}</div>
                      <div className="muted small">{t.landing.exampleDetail}</div>
                    </div>
                  </div>
                  <span className="muted small">{t.landing.exampleMap}</span>
                </div>
              </div>
              <div className="hero-vertical" aria-hidden="true">
                <span className="tag">9:16</span>
                <span className="hero-card-play small">
                  <svg width="16" height="16" viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="#fff" /></svg>
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>

      <div className="landing-wrap">
        <section id="how" className="landing-section">
          <h2>{t.landing.how}</h2>
          <div className="steps">
            {t.landing.steps.map((s, i) => (
              <div key={i} className="step">
                <span className="step-n">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="features" className="landing-section">
          <h2>{t.landing.sharing}</h2>
          <div className="features">
            {t.landing.featureList.map((f, i) => (
              <div key={f.title} className="feature">
                <span className="feature-icon" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">{icons[i % icons.length]}</svg>
                </span>
                <b>{f.title}</b>
                <p>{f.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="landing-section" aria-label={t.landing.weFind}>
          <div className="tags-showcase">
            {["ACE", "4K", "1v3", "NOSCOPE", "ENTRY 2K", "WALLBANG", "SMOKE"].map((t) => (
              <span key={t} className={t === "ACE" ? "tag tag-ace" : "tag"}>{t}</span>
            ))}
          </div>
        </section>

        <section className="landing-cta">
          <h2>{t.landing.ctaTitle}</h2>
          {cta}
        </section>

        <footer className="landing-foot">
          <Logo />
          <span>{t.landing.footer}</span>
          <a href="https://nagatopa1n.github.io/cshighlite/privacy.html">{t.common.privacy}</a>
        </footer>
      </div>
    </div>
  );
}
