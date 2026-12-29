"use client";
import { useRef, useState } from "react";
import type { IHeaderParams } from "ag-grid-community";
import { ColumnLabel, EditIcon, MoreIcon } from "@/components/icons";
import { focusedRowId, useRuns } from "@/components/run-context";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SCOPES } from "@/lib/run-scope";
import { stepOf, waitingTitle } from "@/lib/run-pick";

// An email column's header: its name, a dot while a run is on its step (progress and Stop are in the status bar), and the
// menu to edit and run it.
// Subject and Email 1 share step 1, so both headers show the same run and the same menu.
export function EmailColumnHeader(p: IHeaderParams) {
  const { view, llmReady, runScope, editColumn } = useRuns();
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const step = stepOf(p.column.getColDef().field);
  if (step === null) return <ColumnLabel displayName={p.displayName} />;
  const active = view.active.find((r) => r.step === step); // shortcut: shows the oldest run on this step; two at once are rare
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      <ColumnLabel displayName={p.displayName} />
      {/* the full "Waiting for Claude Code" badge does not fit a 180px header: a dot here, the badge in Edit column */}
      {view.waiting ? (
        <span role="img" aria-label={`Waiting for Claude Code. ${waitingTitle(view.waiting.by)}`} title={`Waiting for Claude Code. ${waitingTitle(view.waiting.by)}`}
              className="size-1.5 shrink-0 rounded-full bg-warning" />
      ) : null}
      {active ? (
        <span role="img" aria-label={`Email ${step} is running`} title={`Email ${step}: ${active.done} written, ${active.failed} failed, of ${active.total}`}
              className="size-1.5 shrink-0 animate-pulse rounded-full bg-(--tag-violet-ink) motion-reduce:animate-none" />
      ) : null}
      {/* the focused cell is read as the menu opens, before the header takes focus */}
      <DropdownMenu onOpenChange={(o) => { if (o) setFocusedId(focusedRowId(p.api)); }}>
        <DropdownMenuTrigger asChild>
          <Button ref={trigger} size="icon-xs" variant="ghost" className="ml-auto" aria-label={`${p.displayName} column menu`} title="Edit or run this column">
            <MoreIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onSelect={() => editColumn({ step, api: p.api, focusedId })}><EditIcon />Edit column</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>{llmReady ? `Run Email ${step} on` : "Add LLM_KEY to .env.app"}</DropdownMenuLabel>
          {SCOPES.filter((s) => s !== "This row" || focusedId).map((s) => (
            <DropdownMenuItem key={s} disabled={!llmReady} onSelect={() => void runScope(step, s, p.api, focusedId)}>{s}</DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          {/* the custom header replaces the grid's filter button, so the filter opens from here */}
          <DropdownMenuItem onSelect={() => setTimeout(() => trigger.current && p.showFilter(trigger.current))}>Filter</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
