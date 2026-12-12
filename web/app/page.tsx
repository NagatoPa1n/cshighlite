"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Logo from "@/components/Logo";
import { api, signInUrl } from "@/lib/api";

const STEPS = [
  { n: "01", title: "Sign in with FACEIT", text: "Your recent CS2 matches are imported automatically. No match links to paste." },
  { n: "02", title: "We find your plays", text: "Every demo is read round by round for aces, 4Ks, clutches, entry frags and special kills." },
  { n: "03", title: "Get your clips", text: "Pick your moments, choose 16:9 or vertical, and download or share in one click." },
];

const FEATURES = [
  { title: "Vertical for TikTok", text: "9:16 clips that keep the crosshair and killfeed in frame." },
  { title: "Rendered in CS2", text: "Recorded in-game from the demo, not a screen recording." },
  { title: "Highlite Reels", text: "Put your best plays in order and get one edited video with music." },
  { title: "Your FACEIT level", text: "Every video ends with your level, ELO and the clip name." },
];

export default function Home() {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    api.me().then(() => setSignedIn(true)).catch(() => setSignedIn(false));
  }, []);

  const cta = signedIn ? (
    <Link href="/matches" className="btn btn-lg">Go to my matches</Link>
  ) : (
    <a href={signInUrl} className="btn btn-lg btn-faceit">Sign in with FACEIT</a>
  );

  return (
    <div className="landing">
      <div className="landing-hero">
        <div className="landing-wrap">
          <header className="landing-head">
            <Link href="/" aria-label="CSHighlite home"><Logo /></Link>
            <nav className="landing-nav" aria-label="Main">
              <a href="#how">How it works</a>
              <a href="#features">Features</a>
            </nav>
            {signedIn ? (
              <Link href="/matches" className="btn btn-sm">My matches</Link>
            ) : (
              <a href={signInUrl} className="btn btn-ghost btn-sm">Sign in with FACEIT</a>
            )}
          </header>

          <section className="hero">
            <div className="hero-text">
              <span className="hero-pill">For FACEIT CS2 players</span>
              <h1>
                Your best FACEIT plays,<br />
                <span className="accent">clipped automatically.</span>
              </h1>
              <p className="lead">
                CSHighlite reads the demos of your FACEIT matches, finds every ace, clutch and multi-kill,
                and turns them into clips and Highlite Reels for TikTok, YouTube and Telegram.
              </p>
              <div className="hero-actions">{cta}</div>
              <p className="hero-note">Free to start · Only your own matches · Not affiliated with FACEIT or Valve</p>
            </div>

            <div className="hero-card" aria-label="Example highlight">
              <div className="hero-card-pic">
                <span className="tag tag-ace">ACE</span>
                <span className="hero-card-map">Mirage · Round 14</span>
                <span className="hero-card-play" aria-hidden="true">
                  <svg width="26" height="26" viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="#fff" /></svg>
                </span>
              </div>
              <div className="hero-card-body">
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span className="level-ring" aria-label="FACEIT level 10">10</span>
                  <div>
                    <div style={{ color: "#fff", fontWeight: 600 }}>5 kills in 9 seconds</div>
                    <div className="muted small">AK-47 · 4 headshots · example clip</div>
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
          <h2>How it works</h2>
          <div className="steps">
            {STEPS.map((s) => (
              <div key={s.n} className="step">
                <span className="step-n">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="features" className="landing-section">
          <h2>Made for sharing</h2>
          <div className="features">
            {FEATURES.map((f) => (
              <div key={f.title} className="feature">
                <b>{f.title}</b>
                <p>{f.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="landing-section" aria-label="Highlights we find">
          <div className="tags-showcase">
            {["ACE", "4K", "1v3", "NOSCOPE", "ENTRY 2K", "WALLBANG", "SMOKE"].map((t) => (
              <span key={t} className={t === "ACE" ? "tag tag-ace" : "tag"}>{t}</span>
            ))}
          </div>
        </section>

        <section className="landing-cta">
          <h2>Your next ace deserves a clip</h2>
          {cta}
        </section>

        <footer className="landing-foot">
          <span>© CSHighlite. Not affiliated with, sponsored or endorsed by FACEIT or Valve.</span>
          <a href="https://nagatopa1n.github.io/cshighlite/privacy.html">Privacy policy</a>
        </footer>
      </div>
    </div>
  );
}
