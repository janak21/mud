"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { live } from "@/lib/live";

// Spec ("Stack"): the page refreshes its data when the tab gets focus, so people see each other's changes. A campaign
// sheet fetches only its changed rows (lib/live.ts); other pages re-render whole.
// Coming back fires both "visibilitychange" and "focus": one refresh per return, and none within 5 s of the last.
export function RefreshOnFocus() {
  const router = useRouter();
  useEffect(() => {
    live.setFallback(() => router.refresh());
    let last = Date.now();
    const onShow = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 5000) return;
      last = Date.now();
      live.changed();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => { document.removeEventListener("visibilitychange", onShow); window.removeEventListener("focus", onShow); };
  }, [router]);
  return null;
}
