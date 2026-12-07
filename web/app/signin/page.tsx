"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { LogoMark } from "@/components/Logo";
import { signInUrl } from "@/lib/api";

function SignInCard() {
  const failed = useSearchParams().has("error");

  return (
    <div className="signin-card">
      <div className="signin-top">
        <Link href="/" aria-label="CSHighlite home"><LogoMark size={52} /></Link>
        <h1>Sign in to get your clips</h1>
        <p>We load your FACEIT matches automatically and find your highlights. No match links needed.</p>
      </div>
      {failed && (
        <div className="alert alert-bad">
          Sign-in with FACEIT didn&apos;t work. Please try again; if it keeps failing, check the backend log.
        </div>
      )}
      <a href={signInUrl} className="btn btn-lg btn-faceit btn-block">Continue with FACEIT</a>
      <ul className="signin-list">
        <li>Your recent matches appear right away</li>
        <li>New matches are imported after you play</li>
        <li>We only read your profile and match history</li>
      </ul>
      <p className="signin-legal">
        Not affiliated with FACEIT or Valve. By continuing you accept the{" "}
        <a href="https://nagatopa1n.github.io/cshighlite/privacy.html">Privacy policy</a>.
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
