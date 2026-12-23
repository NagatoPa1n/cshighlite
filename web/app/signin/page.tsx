"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import { LogoMark } from "@/components/Logo";
import { signInUrl } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

function SignInCard() {
  const failed = useSearchParams().has("error");
  const { t } = useI18n();

  return (
    <div className="signin-card">
      <div className="signin-lang"><ThemeSwitcher /><LanguageSwitcher /></div>
      <div className="signin-top">
        <Link href="/" aria-label={t.common.home}><LogoMark size={52} /></Link>
        {/* CS + orange HIGHLITE, like the logo. Each part has its own span: loose texts break when a translator changes them. */}
        <h1>{t.signin.title.split(/(highlite)/i).map((part, i) => <span key={i} className={i % 2 ? "signin-hl" : undefined}>{part}</span>)}</h1>
        <p>{t.signin.text}</p>
      </div>
      {failed && (
        <div className="alert alert-bad">{t.signin.failed}</div>
      )}
      <a href={signInUrl} className="btn btn-lg btn-faceit btn-block">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0116 0" /></svg>
        {t.signin.continue}
      </a>
      <ul className="signin-list">
        {t.signin.list.map((item) => (
          <li key={item}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--ok)" strokeWidth="2.5" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
            {item}
          </li>
        ))}
      </ul>
      <p className="signin-legal">
        {t.signin.legal}{" "}
        <a href="https://nagatopa1n.github.io/cshighlite/privacy.html">{t.common.privacy}</a>.
      </p>
    </div>
  );
}

export default function SignInPage() {
  return (
    <div className="signin-screen">
      <Suspense>
        <SignInCard />
      </Suspense>
    </div>
  );
}
