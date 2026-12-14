import type { RenderOptions } from "./types";

// The backend doesn't send a video's settings back yet, so this browser remembers them per video
// to show on the video page (Camera, Look, Format, ...).
const KEY = "cshighlite.renderOptions";

export function rememberOptions(renderIds: string[], options: RenderOptions) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, RenderOptions>;
    for (const id of renderIds) all[id] = options;
    // Keep the newest 200.
    const ids = Object.keys(all);
    for (const id of ids.slice(0, Math.max(0, ids.length - 200))) delete all[id];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage can be full or blocked; the video page then just doesn't show the settings.
  }
}

export function rememberedOptions(renderId: string): RenderOptions | null {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, RenderOptions>)[renderId] ?? null;
  } catch {
    return null;
  }
}
