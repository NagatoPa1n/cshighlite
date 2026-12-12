"use client";

import { DICTS, LOCALES, useI18n } from "@/lib/i18n";

/** EN · RU · UZ buttons. The choice is saved in a cookie, so every page opens in it next time. */
export default function LanguageSwitcher() {
  const { locale, t, setLocale } = useI18n();
  return (
    <div className="lang-switch" role="group" aria-label={t.common.language}>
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
