"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Me } from "@/lib/types";
import Logo from "./Logo";

interface MeContextValue {
  me: Me;
  setMe: (me: Me) => void;
}

const MeContext = createContext<MeContextValue | null>(null);

export function useMe(): MeContextValue {
  const value = useContext(MeContext);
  if (!value) throw new Error("useMe must be used inside AppShell");
  return value;
}

const NAV = [
  { href: "/matches", label: "Matches" },
  { href: "/fragmovie", label: "Fragmovie" },
  { href: "/clips", label: "My clips" },
];

/** Frame for signed-in pages: loads the player, sends signed-out visitors to /signin. */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    api.me().then(setMe).catch((e) => {
      if (e instanceof ApiError && e.status === 401) router.replace("/signin");
      else setError(e.message);
    });
  }, [router]);

  async function signOut() {
    setSigningOut(true);
    try {
      await api.logout();
    } finally {
      router.replace("/");
    }
  }

  if (error) {
    return (
      <div className="center-screen">
        <div className="card narrow">
          <h2>Can&apos;t load your account</h2>
          <p className="muted">{error}</p>
          <button className="btn" onClick={() => location.reload()}>Try again</button>
        </div>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="center-screen">
        <div className="spinner" aria-label="Loading" />
      </div>
    );
  }

  return (
    <MeContext.Provider value={{ me, setMe }}>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/matches" className="brand"><Logo /></Link>
          <nav className="nav">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={pathname.startsWith(item.href) ? "nav-link active" : "nav-link"}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="user">
            {me.avatarUrl ? (
              <img className="avatar" src={me.avatarUrl} alt="" />
            ) : (
              <span className="avatar avatar-fallback">{me.nickname.charAt(0).toUpperCase()}</span>
            )}
            <span className="user-name">{me.nickname}</span>
            {me.plan === "PRO" && <span className="plan">PRO</span>}
            <button className="btn btn-ghost btn-sm" onClick={signOut} disabled={signingOut}>
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="page">{children}</main>
    </MeContext.Provider>
  );
}
