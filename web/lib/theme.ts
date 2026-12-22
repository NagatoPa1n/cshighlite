// Dark and light mode. Shared by the server (root layout) and the browser.

export type Theme = "dark" | "light";
/** Only when nothing is known: no pick, no Telegram, and the browser does not tell the device's mode. */
export const DEFAULT_THEME: Theme = "dark";

/** The chosen mode is kept in this cookie for a year, so the server renders pages in it (no flash). */
export const THEME_COOKIE = "cshl-theme";

/** Inside the Telegram Mini App: Telegram's own mode, used while the visitor has not picked one. */
export const TG_THEME_COOKIE = "cshl-tg-theme";

/** Page background per mode, for the browser's own bars and Telegram's header. Same as --bg in globals.css. */
export const THEME_BG: Record<Theme, string> = { dark: "#0b0b0c", light: "#cccccc" };

export function themeFrom(value: string | null | undefined): Theme {
  return value === "light" ? "light" : DEFAULT_THEME;
}

/**
 * Runs before the page is drawn, so the first picture is already in the right mode:
 * the mode picked with the switch, else Telegram's (Mini App), else the phone's or computer's own.
 * Telegram opens the Mini App with its colors in the address (#...tgWebAppThemeParams={"bg_color":"#17212b",...});
 * the brightness test is the one Telegram's own script uses for colorScheme.
 * data-auto-theme on <html> is the mode without a pick.
 */
export const THEME_SCRIPT = `(function(){try{
var d=document.documentElement,c=document.cookie,t=(/(?:^|; )${TG_THEME_COOKIE}=(dark|light)/.exec(c)||[])[1];
try{var p=new URLSearchParams(location.hash.slice(1)).get("tgWebAppThemeParams"),m=p&&/^#?([0-9a-f]{6})$/i.exec(JSON.parse(p).bg_color||"");
if(m){var n=parseInt(m[1],16),r=n>>16,g=n>>8&255,b=n&255;t=Math.sqrt(.299*r*r+.587*g*g+.114*b*b)<120?"dark":"light";
document.cookie="${TG_THEME_COOKIE}="+t+"; path=/; samesite=lax"}}catch(e){}
t=t||(matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");
d.dataset.autoTheme=t;
if(!/(?:^|; )${THEME_COOKIE}=(dark|light)/.test(c))d.dataset.theme=t;
}catch(e){}})()`;
