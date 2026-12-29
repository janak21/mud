"use client";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

// Fluid hover (fluidfunctionalism.com/docs/fluid-hover): one highlight follows the pointer and sits on the item nearest
// to it, so there are no dead zones between rows and the target is lit before the click. Items inside carry
// data-fluid-item. Mouse only: touch and keyboard keep their own states. One element, one transform per move.
// With reduced motion the tier durations are 0, so it jumps instead of sliding.
export function FluidHover({ axis = "y", className, children, ...rest }: { axis?: "x" | "y" } & React.ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const box = ref.current, hl = light.current;
    if (!box || !hl) return;
    let shown = false;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const at = axis === "y" ? e.clientY : e.clientX;
      let best: DOMRect | null = null, gap = Infinity;
      for (const el of box.querySelectorAll<HTMLElement>("[data-fluid-item]")) {
        const b = el.getBoundingClientRect();
        if (!b.height) continue; // hidden (a collapsed label row)
        const d = Math.abs((axis === "y" ? b.top + b.height / 2 : b.left + b.width / 2) - at);
        if (d < gap) { gap = d; best = b; }
      }
      if (!best) return;
      const o = box.getBoundingClientRect();
      if (!shown) hl.style.transitionProperty = "opacity"; // first entry: appear in place, then slide from there
      hl.style.transform = `translate(${best.left - o.left + box.scrollLeft}px, ${best.top - o.top + box.scrollTop}px)`;
      hl.style.width = `${best.width}px`;
      hl.style.height = `${best.height}px`;
      hl.style.opacity = "1";
      if (!shown) { void hl.offsetWidth; hl.style.transitionProperty = ""; shown = true; }
    };
    const leave = () => { shown = false; hl.style.opacity = "0"; };
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerleave", leave);
    return () => { box.removeEventListener("pointermove", move); box.removeEventListener("pointerleave", leave); };
  }, [axis]);
  return (
    <div ref={ref} className={cn("relative", className)} {...rest}>
      <span ref={light} aria-hidden
            className="pointer-events-none absolute top-0 left-0 rounded-lg bg-hover opacity-0 transition-[transform,width,height,opacity] duration-(--fast) ease-spring" />
      {children}
    </div>
  );
}
