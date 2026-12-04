import type { Highlight } from "./types";

// The fragmovie being built is kept in this browser until it's rendered,
// so highlights can be collected from several match pages.
const KEY = "cshighlite.fragmovie";
export const FRAGMOVIE_MAX = 20;

export function loadFragmovie(): Highlight[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Highlight[]) : [];
  } catch {
    return [];
  }
}

export function saveFragmovie(list: Highlight[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, FRAGMOVIE_MAX)));
  } catch {
    // storage unavailable (private window): the builder still works for this page view
  }
}

/** Adds highlights not already in the list; returns how many were added. */
export function addToFragmovie(items: Highlight[]): number {
  const list = loadFragmovie();
  const ids = new Set(list.map((h) => h.id));
  let added = 0;
  for (const h of items) {
    if (!ids.has(h.id) && list.length < FRAGMOVIE_MAX) {
      list.push(h);
      ids.add(h.id);
      added++;
    }
  }
  saveFragmovie(list);
  return added;
}
