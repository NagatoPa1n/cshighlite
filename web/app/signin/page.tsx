"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import Logo from "@/components/Logo";
import { signInUrl } from "@/lib/api";

function SignInCard() {
  const failed = useSearchParams().has("error");

  return (
    <div className="card narrow signin">
      <Link href="/" className="brand"><Logo /></Link>
      <h2>Sign in</h2>
      <p className="muted">Use your FACEIT account. We only read your profile and match history.</p>
      {failed && (
        <div className="alert alert-bad">
          Sign-in with FACEIT didn&apos;t work. Please try again; if it keeps failing, check the backend log.
        </div>
      )}
      <a href={signInUrl} className="btn btn-lg btn-faceit btn-block">Sign in with FACEIT</a>
    </div>
  );
}

export default function SignInPage() {
  return (
    <div className="center-screen">
      <Suspense>
        <SignInCard />
      </Suspense>
    </div>
  );
}
