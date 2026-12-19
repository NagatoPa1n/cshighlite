"use client";

import { useRef } from "react";
import { DICTS, LOCALES, useI18n } from "@/lib/i18n";
import { useSlidePill } from "@/lib/useSlidePill";

/** EN · RU · UZ buttons. The choice is saved in a cookie, so every page opens in it next time. */
export default function LanguageSwitcher() {
  const { locale, t, setLocale } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  useSlidePill(box, "button.on");
  return (
    <div ref={box} className="lang-switch" role="group" aria-label={t.common.language}>
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          className={l === locale ? "on" : ""}
          aria-pressed={l === locale}
          title={DICTS[l].langName}
          onClick={() => l !== locale && setLocale(l)}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
