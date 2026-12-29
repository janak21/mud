"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const WAIT = 400, QUICK = 300; // ms before one shows, and how soon after one closes the next shows at once
const GAP = 6, EDGE = 8;

type Box = { left: number; right: number; top: number; bottom: number };
type Size = { width: number; height: number };

// Above the thing and centred on it; below when there is no room, and never past the window's edge.
export function place(box: Box, size: Size, view: Size) {
  const left = Math.min(Math.max(EDGE, (box.left + box.right - size.width) / 2), view.width - size.width - EDGE);
  const above = box.top - size.height - GAP;
  return { left, top: above >= EDGE ? above : Math.min(box.bottom + GAP, view.height - size.height - EDGE) };
}

// Every `title` in the app becomes this tooltip, so a title is all a component needs. While the mouse is on a thing its
// title moves here (or the browser would show its own too) and goes back after; keyboard focus leaves it in place,
// because the title is also what a screen reader says.
export function Tooltips() {
  const [tip, setTip] = useState<{ el: Element; text: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let hovered: Element | null = null, text = "", timer: ReturnType<typeof setTimeout> | undefined, closedAt = 0, showing = false;
    const hide = () => {
      clearTimeout(timer);
      if (showing) closedAt = Date.now();
      showing = false;
      setTip(null);
    };
    const show = (el: Element, words: string) => {
      clearTimeout(timer);
      timer = setTimeout(() => { showing = true; setTip({ el, text: words }); }, Date.now() - closedAt < QUICK ? 0 : WAIT);
    };
    const release = () => {
      // a re-render may have given it a new title meanwhile: that one is the newer
      if (hovered && !hovered.hasAttribute("title")) hovered.setAttribute("title", text);
      hovered = null;
      hide();
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch" || !(e.target instanceof Element)) return; // a tap has no hover
      const next = e.target.closest("[title]");
      if (hovered?.contains(e.target) && !(next && hovered.contains(next))) return; // moved within the same thing
      release();
      const words = next?.getAttribute("title");
      if (!next || !words) return;
      hovered = next; text = words;
      next.removeAttribute("title");
      show(next, words);
    };
    const focus = (e: FocusEvent) => {
      if (!(e.target instanceof Element) || !e.target.matches(":focus-visible")) return;
      const words = e.target.getAttribute("title");
      if (words) show(e.target, words);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerdown", hide); // a click is the person acting, not reading
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", hide);
    document.addEventListener("scroll", hide, true); // the thing it points at has moved
    document.addEventListener("keydown", esc);
    const gone = setInterval(() => { if (hovered && !hovered.isConnected) release(); }, 250); // a row that re-rendered under the mouse fires no pointerout
    return () => {
      clearTimeout(timer); clearInterval(gone); release();
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("scroll", hide, true);
      document.removeEventListener("keydown", esc);
    };
  }, []);

  useLayoutEffect(() => {
    const me = box.current;
    if (!me || !tip) return;
    const { left, top } = place(tip.el.getBoundingClientRect(), me.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight });
    Object.assign(me.style, { left: `${left}px`, top: `${top}px`, visibility: "visible" });
  }, [tip]);

  if (!tip) return null;
  return createPortal(
    <div ref={box} aria-hidden style={{ visibility: "hidden" }}
         className="pointer-events-none fixed top-0 left-0 z-60 line-clamp-14 max-w-80 animate-in rounded-lg bg-popover px-2.5 py-1.5 text-xs leading-[1.125rem] wrap-anywhere whitespace-pre-line text-popover-foreground shadow-5 duration-(--fast) fade-in-0">
      {tip.text}
    </div>, document.body);
}
