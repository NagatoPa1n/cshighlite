"use client";

import { useEffect, type RefObject } from "react";

/**
 * Sliding highlight for tab-like bars (bottom tab bar, sidebar, EN/RU/UZ switch).
 * Finds the active item inside `ref` (the last one matching `activeSelector`), and sets
 * --pill-x/y/w/h on the container so its ::before glides to that item. Watches class
 * changes, so it follows page switches, language changes and the account sheet by itself.
 * Pass `mounted` when the bar appears later (after loading), so the hook attaches then.
 */
export function useSlidePill(ref: RefObject<HTMLElement | null>, activeSelector: string, mounted: unknown = true) {
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    let frame = 0;

    const place = () => {
      const items = box.querySelectorAll<HTMLElement>(activeSelector);
      const item = items[items.length - 1];
      if (!item || item.offsetWidth === 0) {
        // Only touch the class when it changes: rewriting it would wake the observer again.
        if (box.classList.contains("has-pill")) box.classList.remove("has-pill", "pill-ready");
        return;
      }
      // Measured against the bar itself (inside its border), so it works however the bar is positioned.
      const b = box.getBoundingClientRect();
      const r = item.getBoundingClientRect();
      box.style.setProperty("--pill-x", `${r.left - b.left - box.clientLeft + box.scrollLeft}px`);
      box.style.setProperty("--pill-y", `${r.top - b.top - box.clientTop + box.scrollTop}px`);
      box.style.setProperty("--pill-w", `${r.width}px`);
      box.style.setProperty("--pill-h", `${r.height}px`);
      if (!box.classList.contains("has-pill")) {
        box.classList.add("has-pill");
        // First placement: jump into place, then turn on the glide.
        frame = requestAnimationFrame(() => {
          if (!box.classList.contains("pill-ready")) box.classList.add("pill-ready");
        });
      }
    };

    place();
    const classes = new MutationObserver((changes) => {
      if (changes.some((c) => c.type === "childList" || c.target !== box)) place();
    });
    classes.observe(box, { subtree: true, attributes: true, attributeFilter: ["class"], childList: true });
    const sizes = new ResizeObserver(place);
    sizes.observe(box);
    window.addEventListener("resize", place);
    return () => {
      cancelAnimationFrame(frame);
      classes.disconnect();
      sizes.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [ref, activeSelector, mounted]);
}
