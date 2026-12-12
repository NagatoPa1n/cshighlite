"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { LogoMark } from "@/components/Logo";
import { signInUrl } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

function SignInCard() {
  const failed = useSearchParams().has("error");
  const { t } = useI18n();

  return (
    <div className="signin-card">
      <div className="signin-top">
        <Link href="/" aria-label={t.common.home}><LogoMark size={52} /></Link>
        <h1>{t.signin.title}</h1>
        <p>{t.signin.text}</p>
      </div>
      {failed && (
        <div className="alert alert-bad">{t.signin.failed}</div>
      )}
      <a href={signInUrl} className="btn btn-lg btn-faceit btn-block">{t.signin.continue}</a>
      <ul className="signin-list">
        {t.signin.list.map((item) => <li key={item}>{item}</li>)}
      </ul>
      <p className="signin-legal">
        {t.signin.legal}{" "}
        <a href="https://nagatopa1n.github.io/cshighlite/privacy.html">{t.common.privacy}</a>.
      </p>
      <div className="signin-lang"><LanguageSwitcher /></div>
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
