"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import Logo from "@/components/Logo";
import { api, signInUrl } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

export default function Home() {
  const { t } = useI18n();
  const [signedIn, setSignedIn] = useState(false);
  const [paymentsOpen, setPaymentsOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const reelRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  // The example videos load and play only while they are on screen; with data saver on, the pictures stay.
  useEffect(() => {
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saver) return;
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const video = e.target as HTMLVideoElement;
        if (e.isIntersecting) video.play().catch(() => {});
        else video.pause();
      }
    }, { threshold: 0.2 });
    [videoRef.current, reelRef.current].forEach((v) => v && seen.observe(v));
    return () => seen.disconnect();
  }, []);
  function toggleSound() {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    if (!v.muted) v.play().catch(() => {});
    setMuted(v.muted);
  }

  useEffect(() => {
    api.me().then(() => setSignedIn(true)).catch(() => setSignedIn(false));
    api.paymentConfig().then((c) => setPaymentsOpen(c.payme)).catch(() => {});
  }, []);

  const userIcon = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0116 0" />
    </svg>
  );
  const cta = signedIn ? (
    <Link href="/matches" className="btn btn-lg">{t.common.goToMyMatches}</Link>
  ) : (
    <a href={signInUrl} className="btn btn-lg btn-faceit">{userIcon}{t.common.signInFaceit}</a>
  );

  const check = (color: string) => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.4" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
  );
  const icons = [
    <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M10 9l5 3-5 3z" /></>,
    <><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M2 9h20M7 4v5M12 4v5M17 4v5" /></>,
    <><path d="M9 4l-6 2v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" /></>,
    <><path d="M5 6h14v9H9l-4 4z" /><path d="M8 10h8" /></>,
    <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 10.7l6.8-4M8.6 13.3l6.8 4" /></>,
    <><path d="M20 12a8 8 0 01-14 5M4 12a8 8 0 0114-5M18 3v4h-4M6 21v-4h4" /></>,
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
              <a href="#pricing">{t.landing.pricing}</a>
            </nav>
            <div className="landing-head-right">
              <ThemeSwitcher />
              <LanguageSwitcher />
              {signedIn ? (
                <Link href="/matches" className="btn btn-sm">{t.common.myMatches}</Link>
              ) : (
                <a href={signInUrl} className="btn btn-ghost btn-sm" aria-label={t.common.signInFaceit}>
                  <span className="wide-only">{t.common.signInFaceit}</span><span className="phone-only">{t.common.signInShort}</span>
                </a>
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
              <h1>{t.landing.title}</h1>
              <p className="lead">{t.landing.lead}</p>
              <div className="hero-actions">
                {cta}
                <a href="#example" className="btn btn-lg btn-ghost">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M7 5l12 7-12 7z" /></svg>
                  {t.landing.seeExample}
                </a>
              </div>
              <p className="hero-note">{t.landing.note}</p>
            </div>

            <div className="hero-visual" id="example" aria-label={t.landing.example}>
              <span className="hero-glow" aria-hidden="true" />
              <div className="hero-card">
                <div className="hero-card-pic hero-card-video">
                  <video
                    ref={videoRef}
                    src="/example-ace.mp4"
                    poster="/example-ace.jpg"
                    muted
                    loop
                    playsInline
                    preload="none"
                  />
                  <button
                    type="button"
                    className="hero-sound"
                    onClick={toggleSound}
                    aria-label={muted ? t.landing.soundOn : t.landing.soundOff}
                    title={muted ? t.landing.soundOn : t.landing.soundOff}
                  >
                    {muted ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4zM23 9l-6 6M17 9l6 6" /></svg>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14" /></svg>
                    )}
                  </button>
                </div>
                <div className="hero-card-body">
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div>
                      <div style={{ color: "var(--fg)", fontWeight: 600 }}>{t.landing.exampleTitle}</div>
                      <div className="muted small">{t.landing.exampleDetail}</div>
                    </div>
                  </div>
                  <span className="muted small">{t.landing.exampleMap}</span>
                </div>
              </div>
              <div className="hero-vertical" aria-hidden="true">
                <video
                  ref={reelRef}
                  src="/example-reel-vertical.v2.mp4"
                  poster="/example-reel-vertical.jpg"
                  muted
                  loop
                  playsInline
                  preload="none"
                />
                <span className="tag">9:16</span>
              </div>
            </div>
          </section>
        </div>
      </div>

      <div className="landing-wrap">
        <section id="how" className="landing-section">
          <h2>{t.landing.how}</h2>
          <p className="section-sub">{t.landing.howSub}</p>
          <div className="steps">
            {t.landing.steps.map((st, i) => (
              <div key={i} className="step">
                <span className="step-n">{i + 1}</span>
                <h3>{st.title}</h3>
                <p>{st.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="features" className="landing-section">
          <h2>{t.landing.featuresTitle}</h2>
          <p className="section-sub">{t.landing.featuresSub}</p>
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

        <section id="pricing" className="landing-section">
          <h2>{t.landing.pricing}</h2>
          <p className="section-sub">{t.landing.pricingSub}</p>
          <div className="plans">
            <div className="plan-card">
              <h3>{t.landing.free}</h3>
              <p className="plan-price"><b>0</b> {t.landing.perMonth}</p>
              <p className="muted">{t.landing.freeSub}</p>
              <ul>
                {t.landing.freeList.map((x) => <li key={x}>{check("#32d583")}{x}</li>)}
              </ul>
              {signedIn ? (
                <Link href="/matches" className="btn btn-ghost btn-block">{t.common.goToMyMatches}</Link>
              ) : (
                <a href={signInUrl} className="btn btn-ghost btn-block">{t.landing.startFree}</a>
              )}
            </div>
            <div className="plan-card pro">
              <div className="plan-top">
                <h3>{t.landing.pro}</h3>
                {!paymentsOpen && <span className="tag tag-ace">{t.landing.comingSoon}</span>}
              </div>
              <p className="plan-price"><b>25 000</b> {t.landing.perMonth}</p>
              <p className="muted">{t.landing.proSub}</p>
              <ul>
                {t.landing.proList.map((x) => <li key={x}>{check("#ff5a00")}{x}</li>)}
              </ul>
              {signedIn ? (
                <Link href="/pro" className="btn btn-block">{t.landing.goPro}</Link>
              ) : (
                <a href={signInUrl} className="btn btn-block">{t.landing.goPro}</a>
              )}
            </div>
          </div>
        </section>

        <footer className="landing-foot">
          <Logo />
          <span>{t.landing.footer}</span>
          <span className="foot-links">
            <a href="https://www.instagram.com/cshighliteuz/" target="_blank" rel="noopener me" className="foot-ig" aria-label="Instagram @cshighliteuz"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" /></svg> @cshighliteuz</a>
            <a href="https://nagatopa1n.github.io/cshighlite/privacy.html">{t.common.privacy}</a>
          </span>
        </footer>
      </div>
    </div>
  );
}
