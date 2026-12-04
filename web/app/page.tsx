"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Logo from "@/components/Logo";
import { api, signInUrl } from "@/lib/api";

const STEPS = [
  { n: "1", title: "Sign in with FACEIT", text: "Your recent CS2 matches are imported automatically." },
  { n: "2", title: "We find your moments", text: "Aces, 4Ks, clutches, entry frags and special kills, scored and sorted." },
  { n: "3", title: "Get your clips", text: "Render single clips or stitch your best plays into a fragmovie." },
];

export default function Home() {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    api.me().then(() => setSignedIn(true)).catch(() => setSignedIn(false));
  }, []);

  return (
    <div className="landing">
      <header className="topbar topbar-plain">
        <div className="topbar-inner">
          <Logo />
          {signedIn ? (
            <Link href="/matches" className="btn btn-sm">My matches</Link>
          ) : (
            <a href={signInUrl} className="btn btn-ghost btn-sm">Sign in</a>
          )}
        </div>
      </header>

      <section className="hero">
        <p className="eyebrow">CS2 · FACEIT</p>
        <h1>
          Your best plays,<br />
          <span className="accent">cut automatically.</span>
        </h1>
        <p className="lead">
          cshighlite reads the demos of your FACEIT matches, finds every ace, clutch and multi-kill,
          and turns them into clips and fragmovies.
        </p>
        <div className="hero-actions">
          {signedIn ? (
            <Link href="/matches" className="btn btn-lg">Go to my matches</Link>
          ) : (
            <a href={signInUrl} className="btn btn-lg btn-faceit">Sign in with FACEIT</a>
          )}
        </div>
      </section>

      <section className="steps">
        {STEPS.map((s) => (
          <div key={s.n} className="step">
            <span className="step-n">{s.n}</span>
            <h3>{s.title}</h3>
            <p className="muted">{s.text}</p>
          </div>
        ))}
      </section>

      <section className="tags-showcase">
        {["ACE", "4K", "1v3 CLUTCH", "NOSCOPE", "ENTRY 2K", "WALLBANG"].map((t, i) => (
          <span key={t} className={`tag tag-${["ace", "fourk", "clutch", "special", "entry", "threek"][i]}`}>{t}</span>
        ))}
      </section>
    </div>
  );
}
