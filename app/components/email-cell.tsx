"use client";
import type { GridApi, ICellRendererParams } from "ag-grid-community";
import { RunIcon, SuggestionIcon } from "@/components/icons";
import { useRuns } from "@/components/run-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cellKey, cellText, inFlight, stepOf } from "@/lib/run-pick";
import type { CellState, RunView } from "@/lib/run-view";
import { cn } from "@/lib/utils";

// Queued, Running, Stopping (its run was stopped: the call in flight ends cancelled, nothing is written) or Failed.
function RunBadge({ cell, view }: { cell: CellState | undefined; view: RunView }) {
  if (inFlight(cell)) {
    const stopping = !view.active.some((r) => r.runId === cell?.run?.runId);
    return <Badge variant="violet">{stopping ? "Stopping" : cell?.run?.status === "queued" ? "Queued" : "Running"}</Badge>;
  }
  return cell?.run?.status === "failed" ? <Badge variant="red" title={cell.run.error ?? "The run failed"}>Failed</Badge> : null;
}

// Runs the step for this row's company; shows on row hover.
function RunButton({ step, companyId, api, className }: { step: number; companyId: string; api: GridApi; className?: string }) {
  const { llmReady, runScope } = useRuns();
  return (
    // aria-disabled, not disabled: a disabled button gets no hover, so its title could never say why
    <Button size="icon-xs" variant="ghost" aria-label={`Run Email ${step} on this row`} aria-disabled={!llmReady || undefined}
            title={llmReady ? `Run Email ${step} on this row` : "Add LLM_KEY to .env.app"}
            onClick={() => { if (llmReady) void runScope(step, "This row", api, companyId); }}
            className={cn("opacity-0 focus-visible:opacity-100", className,
              llmReady ? "in-[.ag-row:hover]:opacity-100" : "cursor-not-allowed hover:bg-transparent hover:text-muted-foreground in-[.ag-row:hover]:opacity-45")}>
      <RunIcon />
    </Button>
  );
}

// A company's draft for one step: the subject or the first line of the email, its state, and a run button on row hover.
export function EmailCell(p: ICellRendererParams<{ companyId: string }>) {
  const { view } = useRuns();
  const id = p.data?.companyId;
  const field = p.colDef?.field;
  const step = stepOf(field);
  if (!id || step === null) return null;
  const cell = view.cells[cellKey(id, step)];
  const text = cellText(cell, field);
  const busy = inFlight(cell);
  return (
    <div className="flex h-full min-w-0 items-center gap-1.5">
      {text ? <span className="min-w-0 truncate" title={text}>{text.split("\n")[0]}</span> : <span className="text-faint">No draft</span>}
      <RunBadge cell={cell} view={view} />
      {!busy && cell?.run?.status !== "failed" && cell?.suggestion ? (
        <Badge variant="amber" title="This draft was edited, so the new version waits beside it"><SuggestionIcon />Suggestion</Badge>
      ) : null}
      {!busy ? <RunButton step={step} companyId={id} api={p.api} className="ml-auto" /> : null}
    </div>
  );
}

// A contact's own copy of the step, with its company's run state and a run button. The run writes the company's email
// and this copy follows it, so the Suggestion badge (about the company's draft) stays on Companies.
export function ContactEmailCell(p: ICellRendererParams<{ companyId: string }>) {
  const { view } = useRuns();
  const id = p.data?.companyId;
  const step = stepOf(p.colDef?.field);
  const text = typeof p.value === "string" ? p.value : "";
  if (!id || step === null) return null;
  const cell = view.cells[cellKey(id, step)];
  return (
    <div className="flex h-full min-w-0 items-center gap-1.5">
      <span className="min-w-0 flex-1 truncate" title={text}>{text.split("\n")[0]}</span>
      <span className="flex shrink-0 items-center gap-1">
        <RunBadge cell={cell} view={view} />
        {!inFlight(cell) ? <RunButton step={step} companyId={id} api={p.api} /> : null}
      </span>
    </div>
  );
}
