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
              <span className="hero-pill">{t.landing.pill}</span>
              <h1>
                {t.landing.title1}<br />
                <span className="accent">{t.landing.title2}</span>
              </h1>
              <p className="lead">{t.landing.lead}</p>
              <div className="hero-actions">{cta}</div>
              <p className="hero-note">{t.landing.note}</p>
            </div>

            <div className="hero-card" aria-label={t.landing.example}>
              <div className="hero-card-pic">
                <span className="tag tag-ace">ACE</span>
                <span className="hero-card-map">{t.landing.exampleMap}</span>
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
                <span className="muted small">1080p · 60 fps</span>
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
                <span className="step-n">0{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="features" className="landing-section">
          <h2>{t.landing.sharing}</h2>
          <div className="features">
            {t.landing.featureList.map((f) => (
              <div key={f.title} className="feature">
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
          <span>{t.landing.footer}</span>
          <a href="https://nagatopa1n.github.io/cshighlite/privacy.html">{t.common.privacy}</a>
        </footer>
      </div>
    </div>
  );
}
