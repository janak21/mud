"use client";
import { useState } from "react";
import { AddIcon, CheckIcon, CloseIcon, DownIcon } from "@/components/icons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cleanViewName, type View } from "@/lib/views";
import { cn } from "@/lib/utils";

// A table's views, on the search's row so the table keeps its height. A saved view is the team's; the open one has a menu.
export function ViewTabs({ views, active, onPick, onSave, onUpdate, onDelete }: {
  views: View[]; active: View | null; onPick: (v: View) => void;
  onSave: (name: string) => Promise<boolean>; onUpdate: (v: View) => void; onDelete: (v: View) => void;
}) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const stop = () => { setNaming(false); setName(""); };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cleanViewName(name)) return stop();
    if (await onSave(name)) stop(); // a refused name stays in the box to change
  };
  return (
    <div role="group" aria-label="Views" className="flex min-w-0 items-center gap-0.5 overflow-x-auto p-1 [scrollbar-width:none]">
      {views.map((v) => {
        const on = v.id === active?.id, menu = on && !v.builtIn;
        return (
          <span key={v.id} className={cn("flex h-7 shrink-0 items-center rounded-md text-sm transition-colors duration-(--fast)",
            on ? "bg-surface-3 font-[550] text-foreground shadow-1" : "text-muted-foreground hover:bg-hover hover:text-foreground")}>
            <button type="button" aria-pressed={on} onClick={() => onPick(v)} className={cn("flex h-full items-center gap-1.5 rounded-md pl-2.5", menu ? "pr-0.5" : "pr-2.5")}>
              <span className="weight-stable" data-label={v.name}><span>{v.name}</span></span>
              {v.count == null ? null : <span className="num text-xs font-normal text-muted-foreground">{v.count}</span>}
            </button>
            {menu ? (
              <DropdownMenu>
                <DropdownMenuTrigger aria-label={`${v.name} view menu`} title="Update or delete this view" className="grid h-full w-6 place-items-center rounded-md text-muted-foreground hover:text-foreground">
                  <DownIcon className="size-3.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  <DropdownMenuItem onSelect={() => onUpdate(v)}><CheckIcon />Update to what&apos;s shown</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onDelete(v)} className="text-destructive focus:text-destructive"><CloseIcon />Delete view</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </span>
        );
      })}
      {naming ? (
        <form onSubmit={submit} className="shrink-0">
          <input autoFocus value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Name this view" aria-label="Name this view"
                 onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); stop(); } }} onBlur={() => { if (!name.trim()) stop(); }}
                 className="h-7 w-40 rounded-md bg-surface-3 px-2.5 text-sm shadow-1 outline-none placeholder:text-muted-foreground" />
        </form>
      ) : (
        <button type="button" onClick={() => setNaming(true)} aria-label="Save what's shown as a view" title="Save what's shown as a view"
                className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors duration-(--fast) hover:bg-hover hover:text-foreground">
          <AddIcon className="size-3.5" />
        </button>
      )}
    </div>
  );
}
