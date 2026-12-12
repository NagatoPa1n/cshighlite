"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useState } from "react";
import en, { type Dict } from "./en";
import { LOCALE_COOKIE, type Locale } from "./locales";
import ru from "./ru";
import uz from "./uz";

export type { Dict } from "./en";
export { LOCALES, type Locale } from "./locales";

export const DICTS: Record<Locale, Dict> = { en, ru, uz };

interface I18nValue {
  locale: Locale;
  t: Dict;
  setLocale: (locale: Locale) => void;
}

const I18nContext = createContext<I18nValue>({ locale: "en", t: en, setLocale: () => {} });

/** Gives every page the texts of the chosen language. The root layout passes the language it rendered with. */
export function I18nProvider({ initial, children }: { initial: Locale; children: React.ReactNode }) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<Locale>(initial);

  const setLocale = useCallback((next: Locale) => {
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = next;
    setLocaleState(next);
    router.refresh(); // the server parts (page title) follow the cookie
  }, [router]);

  return <I18nContext.Provider value={{ locale, t: DICTS[locale], setLocale }}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
