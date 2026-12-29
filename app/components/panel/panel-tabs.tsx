"use client";
import { useState } from "react";
import { cn } from "@/lib/utils";

export type PanelTab = { id: string; label: string; count?: number; content: React.ReactNode };

let last = ""; // J/K shows the next row on the same tab, so a reviewer reading emails stays on emails

// The panel's sections, one at a time. Every tab stays mounted: an email being edited must keep its text across a switch.
export function PanelTabs({ tabs }: { tabs: PanelTab[] }) {
  const [open, setOpen] = useState(() => (tabs.some((t) => t.id === last) ? last : tabs[0].id));
  return (
    <>
      <div role="group" aria-label="Sections" className="sticky -top-5 z-10 -mx-6 -mt-5 flex gap-5 border-b border-hairline bg-card px-6">
        {tabs.map((t) => (
          <button key={t.id} type="button" aria-pressed={t.id === open} onClick={() => { last = t.id; setOpen(t.id); }}
                  className={cn("-mb-px flex h-10 items-center gap-1.5 border-b-2 text-sm transition-colors duration-(--fast)",
                    t.id === open ? "border-foreground font-[550] text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t.label}{t.count !== undefined ? <span className="num text-xs font-normal text-faint">{t.count}</span> : null}
          </button>
        ))}
      </div>
      {tabs.map((t) => <div key={t.id} hidden={t.id !== open} className="space-y-6">{t.content}</div>)}
    </>
  );
}
