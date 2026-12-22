"use client";

import { useEffect, type RefObject } from "react";

/**
 * The moving highlight of every tab-like bar (phone tab bar, sidebar, EN/RU/UZ, moon/sun, option bars, filters).
 *
 * At rest it is the bar's ::before, placed on the active item with --pill-x/y/w/h. When the active item changes it lifts
 * into a glass bubble (.pill-lens) that stretches as it travels, enlarges the icons and words it passes over, and settles
 * on the new item. The bubble can also be dragged: letting go picks the item under it.
 *
 * The active item is the last one matching `activeSelector`; class and aria-pressed changes are watched, so the
 * bar follows page switches and clicks by itself.
 */
type Rect = { x: number; y: number; w: number; h: number };

const STIFF = 300; // spring of the travel
const DAMP = 25;
const ZOOM = 0.14; // how much the glass enlarges what is under it
const DRAG_FROM = 6; // px before a press becomes a drag

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Puts the moving highlight on one bar. Returns a function that removes it. */
export function attachPill(box: HTMLElement, activeSelector: string): () => void {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let cur: Rect | null = null;
  let goal: Rect | null = null;
  let vx = 0, vy = 0, lift = 0, vl = 0;
  let frame = 0, last = 0, timer = 0;
  let lens: HTMLElement | null = null;
  let layer: HTMLElement | null = null;
  let drag: { id: number; x0: number; y0: number; on: boolean; gx: number; gy: number } | null = null;

  const items = () => ([...box.children] as HTMLElement[]).filter((e) => e !== lens && e.offsetWidth > 0);
  const choices = () => items().filter((e) => e.matches("a, button") && !(e as HTMLButtonElement).disabled && !e.classList.contains("sidebar-logo"));
  const activeItem = () => {
    const on = box.querySelectorAll<HTMLElement>(activeSelector);
    return on[on.length - 1] as HTMLElement | undefined;
  };

  // Layout position inside the bar's border; not affected by the press-in scale of a tapped button.
  const rectOf = (e: HTMLElement): Rect => {
    if (e.offsetParent === box) return { x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth, h: e.offsetHeight };
    const b = box.getBoundingClientRect();
    const r = e.getBoundingClientRect();
    return { x: r.left - b.left - box.clientLeft + box.scrollLeft, y: r.top - b.top - box.clientTop + box.scrollTop, w: r.width, h: r.height };
  };

  const paint = () => {
    if (!cur) return;
    box.style.setProperty("--pill-x", `${cur.x}px`);
    box.style.setProperty("--pill-y", `${cur.y}px`);
    box.style.setProperty("--pill-w", `${cur.w}px`);
    box.style.setProperty("--pill-h", `${cur.h}px`);
    if (!lens || !layer) return;
    const up = clamp(lift, 0, 1.1);
    const sx = Math.min(Math.abs(vx) * 0.018, cur.w * 0.32);
    const sy = Math.min(Math.abs(vy) * 0.018, cur.h * 0.32);
    const w = cur.w + up * Math.min(cur.w * 0.14, 16) + sx - sy * 0.25;
    const h = cur.h + up * Math.min(cur.h * 0.16, 9) + sy - sx * 0.12;
    const cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2;
    const s = 1 + ZOOM * up;
    lens.style.opacity = String(clamp(lift * 1.6, 0, 1));
    lens.style.width = `${w}px`;
    lens.style.height = `${h}px`;
    lens.style.transform = `translate(${cx - w / 2}px, ${cy - h / 2}px)`;
    layer.style.transform = `translate(${w / 2 - cx * s}px, ${h / 2 - cy * s}px) scale(${s})`;
  };

  /** The bubble holds a copy of the bar's items, so it can show them larger and lit, cut to its own shape. */
  const raise = () => {
    if (lens) return;
    lens = document.createElement("span");
    lens.className = "pill-lens";
    lens.setAttribute("aria-hidden", "true");
    lens.inert = true;
    layer = document.createElement("span");
    layer.className = "pill-lens-items";
    for (const item of items()) {
      const r = rectOf(item);
      const copy = item.cloneNode(true) as HTMLElement;
      copy.classList.remove("on", "active");
      for (const a of ["id", "aria-pressed", "aria-current", "href", "title"]) copy.removeAttribute(a);
      Object.assign(copy.style, { position: "absolute", left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, minHeight: "0", margin: "0" });
      layer.append(copy);
    }
    lens.append(layer);
    box.append(lens);
  };
  const lower = () => {
    lens?.remove();
    lens = layer = null;
    box.classList.remove("pill-lift", "pill-move");
  };

  const settle = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    vx = vy = vl = lift = 0;
    if (goal) cur = { ...goal };
    lower();
    paint();
  };

  const step = (now: number) => {
    if (!cur || !goal) return settle();
    let left = Math.min((now - last) / 1000, 0.05);
    last = now;
    let far = false;
    while (left > 0) {
      const dt = Math.min(left, 1 / 240);
      left -= dt;
      const k = drag?.on ? 900 : STIFF, d = drag?.on ? 52 : DAMP;
      vx += ((goal.x - cur.x) * k - vx * d) * dt;
      vy += ((goal.y - cur.y) * k - vy * d) * dt;
      cur.x += vx * dt;
      cur.y += vy * dt;
      const ease = 1 - Math.exp(-14 * dt);
      cur.w += (goal.w - cur.w) * ease;
      cur.h += (goal.h - cur.h) * ease;
      far = Boolean(drag?.on) || Math.hypot(goal.x - cur.x, goal.y - cur.y) > 5 || Math.hypot(vx, vy) > 120;
      vl += (((far ? 1 : 0) - lift) * (far ? 520 : 240) - vl * (far ? 38 : 27)) * dt;
      lift += vl * dt;
    }
    box.classList.toggle("pill-lift", lift > 0.35);
    box.classList.toggle("pill-move", far || lift > 0.35);
    const still = !drag?.on && Math.hypot(goal.x - cur.x, goal.y - cur.y) < 0.3 && Math.hypot(vx, vy) < 4 && lift < 0.02;
    if (still) return settle();
    paint();
    frame = requestAnimationFrame(step);
  };
  const go = () => {
    if (calm.matches) return settle();
    raise();
    box.classList.add("pill-move");
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(step);
  };

  const place = (glide: boolean) => {
    if (drag?.on) return;
    const item = activeItem();
    if (!item || item.offsetWidth === 0) {
      goal = cur = null;
      settle();
      if (box.classList.contains("has-pill")) box.classList.remove("has-pill");
      return;
    }
    if (!box.classList.contains("has-pill")) box.classList.add("has-pill"); // first: it makes the bar the items' offsetParent
    const r = rectOf(item);
    const moved = !cur || !goal || Math.abs(r.x - goal.x) > 0.5 || Math.abs(r.y - goal.y) > 0.5;
    goal = r;
    if (!cur) settle();
    else if (glide && (moved || frame)) go();
    else if (!frame) settle();
  };

  // ---- dragging the bubble ----
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary || !cur || choices().length < 2) return;
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, on: false, gx: 0, gy: 0 };
  };
  const move = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id || !cur) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    const b = box.getBoundingClientRect();
    const px = e.clientX - b.left - box.clientLeft + box.scrollLeft, py = e.clientY - b.top - box.clientTop + box.scrollTop;
    if (!drag.on) {
      if (Math.hypot(dx, dy) < DRAG_FROM) return;
      if (e.pointerType !== "mouse" && Math.abs(dy) > Math.abs(dx)) { drag = null; return; } // scrolling the page
      drag.on = true;
      clearTimeout(timer);
      try { box.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    }
    const rs = choices().map(rectOf);
    const near = nearest(px, py);
    const w = near ? rectOf(near).w : cur.w, h = near ? rectOf(near).h : cur.h;
    goal = {
      w, h,
      x: clamp(px - w / 2, Math.min(...rs.map((r) => r.x)), Math.max(...rs.map((r) => r.x + r.w)) - w),
      y: clamp(py - h / 2, Math.min(...rs.map((r) => r.y)), Math.max(...rs.map((r) => r.y + r.h)) - h),
    };
    go();
  };
  const nearest = (px: number, py: number) => {
    let best: HTMLElement | null = null, min = Infinity;
    for (const c of choices()) {
      const r = rectOf(c);
      const d = Math.hypot(px - r.x - r.w / 2, py - r.y - r.h / 2);
      if (d < min) { min = d; best = c; }
    }
    return best;
  };
  let swallow = 0;
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dragged = drag.on;
    drag = null;
    if (!dragged || !goal) return;
    swallow = performance.now() + 60; // the click the browser sends after a drag
    const item = e.type === "pointerup" ? nearest(goal.x + goal.w / 2, goal.y + goal.h / 2) : null;
    if (!item || item === activeItem()) return place(true);
    goal = rectOf(item);
    go();
    item.click();
    timer = window.setTimeout(() => place(true), 1500); // the pick was not accepted: go back
  };
  const click = (e: MouseEvent) => {
    if (e.isTrusted && performance.now() < swallow) { e.preventDefault(); e.stopPropagation(); }
  };
  const noNativeDrag = (e: Event) => e.preventDefault();

  place(false);
  const changes = new MutationObserver((list) => {
    if (list.some((c) => c.type === "childList"
      ? ![...c.addedNodes, ...c.removedNodes].every((n) => n instanceof HTMLElement && n.classList.contains("pill-lens"))
      : c.target !== box)) place(true);
  });
  changes.observe(box, { subtree: true, attributes: true, attributeFilter: ["class", "aria-pressed"], childList: true });
  const resized = () => place(false);
  const sizes = new ResizeObserver(resized);
  sizes.observe(box);
  window.addEventListener("resize", resized);
  box.addEventListener("pointerdown", down);
  box.addEventListener("pointermove", move);
  box.addEventListener("pointerup", up);
  box.addEventListener("pointercancel", up);
  box.addEventListener("click", click, true);
  box.addEventListener("dragstart", noNativeDrag);
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    lower();
    changes.disconnect();
    sizes.disconnect();
    window.removeEventListener("resize", resized);
    box.removeEventListener("pointerdown", down);
    box.removeEventListener("pointermove", move);
    box.removeEventListener("pointerup", up);
    box.removeEventListener("pointercancel", up);
    box.removeEventListener("click", click, true);
    box.removeEventListener("dragstart", noNativeDrag);
  };
}

export function useSlidePill(ref: RefObject<HTMLElement | null>, activeSelector: string, mounted: unknown = true) {
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    return attachPill(box, activeSelector);
  }, [ref, activeSelector, mounted]);
}

/**
 * Same highlight for every option bar inside `ref` (all `.segmented` groups on a page),
 * including ones that appear later when a page loads or an option shows more choices.
 */
export function useSlidePillsIn(ref: RefObject<HTMLElement | null>, groupSelector: string, activeSelector: string, mounted: unknown = true) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const attached = new Map<HTMLElement, () => void>();
    const scan = () => {
      const groups = new Set(root.querySelectorAll<HTMLElement>(groupSelector));
      groups.forEach((g) => { if (!attached.has(g)) attached.set(g, attachPill(g, activeSelector)); });
      attached.forEach((stop, g) => { if (!groups.has(g)) { stop(); attached.delete(g); } });
    };
    scan();
    const watch = new MutationObserver((changes) => { if (changes.some((c) => c.addedNodes.length || c.removedNodes.length)) scan(); });
    watch.observe(root, { subtree: true, childList: true });
    return () => { watch.disconnect(); attached.forEach((stop) => stop()); attached.clear(); };
  }, [ref, groupSelector, activeSelector, mounted]);
}
