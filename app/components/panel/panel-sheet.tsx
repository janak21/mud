"use client";
import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { DownIcon, UpIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

// The side panel follows ?panel=<id> in the URL, so a reload or a shared link opens the same row. Opening or closing only
// changes the URL in the browser (history.pushState, which Next.js syncs with useSearchParams): no server request, no reload
// of the table. PanelHost loads the row's data.
// True while the current history entry is one this tab pushed to open a panel; Back (popstate) clears it.
let panelPushed = false;
if (typeof window !== "undefined") window.addEventListener("popstate", () => { panelPushed = false; });

export function usePanelLink() {
  const pathname = usePathname();
  const params = useSearchParams();
  return (id: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (id) next.set("panel", id); else next.delete("panel");
    const q = next.toString();
    const url = q ? `${pathname}?${q}` : pathname;
    if (id && !params.get("panel")) {
      window.history.pushState(null, "", url); // opening adds one entry, so Back closes the panel
      panelPushed = true;
    } else if (!id && panelPushed) {
      panelPushed = false;
      window.history.back(); // closing removes that entry again, so the next Back leaves the page as expected
    } else {
      window.history.replaceState(null, "", url); // another row while a panel is open, or a panel opened from a link
    }
  };
}

// The row ids in the order the grid shows them (after its filter and sort). DataTable writes it; the panel reads it to
// step to the previous or next row without closing, which is how a reviewer works through a list.
export const panelRows = { order: [] as string[] };

export function PanelSheet({ title, description, meta, avatar, footer, children }: {
  title: string; description?: React.ReactNode; meta?: React.ReactNode; avatar?: React.ReactNode; footer?: React.ReactNode; children: React.ReactNode;
}) {
  const go = usePanelLink();
  const id = useSearchParams().get("panel");
  const at = id ? panelRows.order.indexOf(id) : -1;
  const prev = at > 0 ? panelRows.order[at - 1] : null;
  const next = at >= 0 && at < panelRows.order.length - 1 ? panelRows.order[at + 1] : null;
  // The panel docks beside the table instead of covering it (globals.css keeps the page clear of it), and the table stays
  // live: another row's name opens that row here. On a narrow screen it covers the table, with nothing dimmed behind it.
  useEffect(() => {
    document.documentElement.dataset.panel = "open";
    return () => { delete document.documentElement.dataset.panel; };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("input, textarea, select, [contenteditable=true]")) return;
      const to = e.key === "j" || (e.key === "ArrowDown" && e.shiftKey) ? next : e.key === "k" || (e.key === "ArrowUp" && e.shiftKey) ? prev : undefined;
      if (to) { e.preventDefault(); go(to); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prev, next, go]);
  return (
    <Sheet open modal={false} onOpenChange={(open) => { if (!open) go(null); }}>
      <SheetContent className="gap-0 overflow-hidden shadow-3 outline-none data-[side=right]:sm:w-[30rem]!" onInteractOutside={(e) => e.preventDefault()}
                    onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }} /* the panel, not its first button: a ring on that reads as a stray highlight */
                    onEscapeKeyDown={(e) => {
        // Esc while typing leaves the field (a second Esc closes the panel), so unsaved text is never lost by accident
        const field = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("input, textarea");
        if (!field) return;
        e.preventDefault();
        field.blur();
      }}>
        <SheetHeader className="shrink-0 gap-1 border-b border-hairline px-6 pt-5 pb-4 pr-24">
          <div className="flex min-w-0 items-center gap-3.5">
            {avatar}
            <div className="min-w-0 space-y-0.5">
              <SheetTitle className="truncate">{title}</SheetTitle>
              {description ? <SheetDescription className="truncate">{description}</SheetDescription> : null}
            </div>
          </div>
          {meta ? <div className={cn("mt-2 flex flex-wrap items-center gap-1.5", avatar && "pl-[3.875rem]")}>{meta}</div> : null /* under the name, past the avatar */}
          {at >= 0 ? (
            <div className="absolute top-3.5 right-12 flex items-center">
              <Button size="icon-sm" variant="ghost" disabled={!prev} onClick={() => prev && go(prev)} aria-label="Previous row (K)" title="Previous row (K)"><UpIcon /></Button>
              <Button size="icon-sm" variant="ghost" disabled={!next} onClick={() => next && go(next)} aria-label="Next row (J)" title="Next row (J)"><DownIcon /></Button>
            </div>
          ) : null}
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-6 pt-5 pb-10">{children}</div>
        {footer ? <div className="shrink-0 border-t border-hairline px-6 py-3">{footer}</div> : null}
      </SheetContent>
    </Sheet>
  );
}
