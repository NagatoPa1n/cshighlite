import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import TelegramMiniApp from "@/components/TelegramMiniApp";
import VisitTracker from "@/components/VisitTracker";
import { I18nProvider } from "@/lib/i18n";
import en from "@/lib/i18n/en";
import { isLocale, LOCALE_COOKIE, localeFromAcceptLanguage, type Locale } from "@/lib/i18n/locales";
import ru from "@/lib/i18n/ru";
import uz from "@/lib/i18n/uz";
import { DEFAULT_THEME, TG_THEME_COOKIE, THEME_BG, THEME_COOKIE, THEME_SCRIPT, themeFrom, type Theme } from "@/lib/theme";
import "./globals.css";

const META = { en: en.meta, ru: ru.meta, uz: uz.meta };

/** The language picked with the switcher (cookie), else the browser's language if we have it. */
async function currentLocale(): Promise<Locale> {
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(chosen)) return chosen;
  return localeFromAcceptLanguage((await headers()).get("accept-language"));
}

/** The mode picked with the switcher (cookie), else Telegram's in the Mini App. Undefined: the device's mode, which only the browser knows. */
async function knownTheme(): Promise<Theme | undefined> {
  const jar = await cookies();
  const value = jar.get(THEME_COOKIE)?.value || jar.get(TG_THEME_COOKIE)?.value;
  return value ? themeFrom(value) : undefined;
}

export async function generateViewport(): Promise<Viewport> {
  const theme = await knownTheme();
  return {
    width: "device-width",
    initialScale: 1,
    themeColor: theme ? THEME_BG[theme] : [
      { media: "(prefers-color-scheme: light)", color: THEME_BG.light },
      { media: "(prefers-color-scheme: dark)", color: THEME_BG.dark },
    ],
  };
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    ...META[await currentLocale()],
    metadataBase: new URL(process.env.NEXT_PUBLIC_BACKEND_URL ?? "https://cshighlite.uz"),
    manifest: "/manifest.webmanifest",
    other: { google: "notranslate" },
    keywords: ["CSHighlite", "CS2 highlights", "FACEIT highlights", "CS2 clips", "CS2 fragmovie", "FACEIT demo", "highlight reel"],
  };
}

/** iPhone/iPad get the Liquid Glass look, Android phones the One UI look; everything else the plain one. */
async function currentOs(): Promise<"ios" | "android" | "other"> {
  const ua = (await headers()).get("user-agent") ?? "";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "other";
}

/** Tells Google the site and its Instagram belong together. */
const ORG_LD = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "CSHighlite",
  url: "https://cshighlite.uz",
  logo: "https://cshighlite.uz/icon-512.png",
  sameAs: ["https://www.instagram.com/cshighliteuz/", "https://github.com/NagatoPa1n/cshighlite"],
});

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await currentLocale();
  const os = await currentOs();
  const theme = (await knownTheme()) ?? DEFAULT_THEME;
  return (
    // The site has its own EN / RU / UZ. A browser translating it as well swaps the texts under React, and changing the language then crashes the page.
    <html lang={locale} translate="no" className="notranslate" data-os={os} data-theme={theme} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ORG_LD }} />
        <I18nProvider initial={locale}>{children}</I18nProvider>
        <VisitTracker />
        <TelegramMiniApp />
      </body>
    </html>
  );
}
