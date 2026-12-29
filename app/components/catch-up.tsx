"use client";
import { useEffect } from "react";
import { live } from "@/lib/live";

// A view shown again from the browser's copy (staleTimes in next.config.ts) was rendered a while ago: once it is on screen
// it asks for what changed since, as a return to the tab does (lib/live.ts). `at` is the page's asOf(), 15 s early, so a
// fresh render is under 20 s old.
export function CatchUp({ at }: { at: string }) {
  useEffect(() => {
    if (Date.now() - Date.parse(at) < 20_000) return;
    const t = setTimeout(() => live.changed()); // a sheet starts listening in its own effect, which runs after this one
    return () => clearTimeout(t);
  }, [at]);
  return null;
}
