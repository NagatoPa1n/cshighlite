import type { Dict } from "./en";

// The backend names highlights in English ("4 kills in 6 seconds to win a 1v2", "AK-47 · 3 headshots").
// These turn its fixed phrases into the chosen language; anything else (a title the player typed) is kept.

export function highlightTitle(title: string, t: Dict): string {
  const win = /^(.*) to win a 1v(\d+)$/.exec(title);
  if (win) return t.hl.toWin(highlightTitle(win[1], t), Number(win[2]));

  let m: RegExpExecArray | null;
  if ((m = /^(\d+) kills in (\d+) seconds$/.exec(title))) return t.hl.killsIn(Number(m[1]), Number(m[2]));
  if ((m = /^Opening (\d+) kills$/.exec(title))) return t.hl.opening(Number(m[1]));
  if ((m = /^1v(\d+) clutch$/.exec(title))) return t.hl.clutch(Number(m[1]));
  if ((m = /^No-scope ?(.*)$/.exec(title))) return t.hl.noscope(m[1]);
  if ((m = /^Wallbang with the (.+)$/.exec(title))) return t.hl.wallbang(m[1]);
  if (title === "Kill through smoke") return t.hl.smoke;
  if (title === "Kill while flashed") return t.hl.flashed;
  if (title === "Special kill") return t.hl.special;
  if ((m = /^Round (\d+) cut(?: · (\d+) kills?)?$/.exec(title))) {
    const cut = t.hl.roundCut(Number(m[1]));
    return m[2] ? `${cut} · ${t.hl.kills(Number(m[2]))}` : cut;
  }
  return title;
}

export function highlightDetail(detail: string, t: Dict): string {
  if (detail === "Won the round") return t.hl.wonRound;
  const hs = /^(.*) · (\d+) headshots?$/.exec(detail);
  if (hs) return `${hs[1]} · ${t.hl.headshots(Number(hs[2]))}`;
  const cut = /^(.*) (\d+) s$/.exec(detail); // "name · 0:12–0:20 · 8 s"
  if (cut) return `${cut[1]} ${cut[2]} ${t.common.seconds}`;
  return detail;
}
