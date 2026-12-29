"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { live, mergeRows } from "@/lib/live";

// A campaign sheet's rows: the page's render, then only the rows changed since (app/(app)/c/[campaign]/rows) each time
// live.changed() fires (a save, a bulk action, a run's end, a return to the tab). A full server render resets them.
export function useSheetRows<T>(initial: T[], loadedAt: string, campaign: string, sheet: "companies" | "contacts", idOf: (r: T) => string): T[] {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [base, setBase] = useState(initial);
  if (initial !== base) { setBase(initial); setRows(initial); }
  const since = useRef(loadedAt);
  useEffect(() => { since.current = loadedAt; }, [loadedAt]);
  const key = useRef(idOf);
  useEffect(() => { key.current = idOf; });
  useEffect(() => live.onRows(async () => {
    try {
      const r = await fetch(`/c/${encodeURIComponent(campaign)}/rows?sheet=${sheet}&since=${encodeURIComponent(since.current)}`, { cache: "no-store" });
      if (!r.ok) return; // signed out or a failed read: the rows on screen stay, and the next change tries again
      const d = (await r.json()) as { at: string; full?: boolean; rows?: T[]; gone?: string[] };
      if (d.full) { router.refresh(); return; }
      since.current = d.at;
      setRows((prev) => mergeRows(prev, d.rows ?? [], d.gone ?? [], key.current));
    } catch { /* offline: the next change or return to the tab tries again */ }
  }), [campaign, sheet, router]);
  return rows;
}
