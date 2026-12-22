// Dark and light mode. Shared by the server (root layout) and the browser.

export type Theme = "dark" | "light";
export const DEFAULT_THEME: Theme = "dark";

/** The chosen mode is kept in this cookie for a year, so the server renders pages in it (no flash). */
export const THEME_COOKIE = "cshl-theme";

/** Page background per mode, for the browser's own bars and Telegram's header. Same as --bg in globals.css. */
export const THEME_BG: Record<Theme, string> = { dark: "#0b0b0c", light: "#cccccc" };

export function themeFrom(value: string | null | undefined): Theme {
  return value === "light" ? "light" : DEFAULT_THEME;
}
