"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";

export default function NotFound() {
  const { t } = useI18n();
  return (
    <div className="center-screen">
      <div className="card narrow">
        <h2>{t.notFound.title}</h2>
        <p className="muted">{t.notFound.text}</p>
        <Link href="/matches" className="btn">{t.common.goToMyMatches}</Link>
      </div>
    </div>
  );
}
