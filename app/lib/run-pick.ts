// Which companies a column's run menu picks, from the grid as the person sees it. Pure and safe in the browser.
import type { CellState, RecentRun } from "@/lib/run-view";
import type { Scope } from "@/lib/run-scope";

// One cell's key in RunView.cells. It lives here, not in lib/run-view.ts, because the browser cannot import that file
// (it reaches node:crypto through lib/recipe.ts); run-view.ts imports it from here.
export const cellKey = (companyId: string, step: number) => `${companyId}:${step}`;

export const inFlight = (c: CellState | undefined) => c?.run?.status === "queued" || c?.run?.status === "running";

// The email columns and the step each one shows: Subject and Email 1 share step 1.
// subject1/email1-3 are the Companies grid's fields, subject1/body1-3 the Contacts grid's.
export const EMAIL_FIELDS = { subject1: 1, email1: 1, email2: 2, email3: 3, body1: 1, body2: 2, body3: 3 } as const;
export type EmailField = keyof typeof EMAIL_FIELDS;
export const stepOf = (field: string | undefined): number | null => EMAIL_FIELDS[field as EmailField] ?? null;

// The text a cell shows, searches and exports: the subject for Subject, the whole body for an email.
export const cellText = (c: CellState | undefined, field: string | undefined) => (field === "subject1" ? c?.subject : c?.body) ?? "";

// viewIds are in view order (filter, search and sort applied); focusedId is the row of the focused cell.
export function idsForScope(scope: Scope, step: number, viewIds: string[], focusedId: string | null, cells: Record<string, CellState>): string[] {
  const cell = (id: string) => cells[cellKey(id, step)];
  switch (scope) {
    case "This row": return focusedId ? [focusedId] : [];
    case "First 10 rows in the view": return viewIds.slice(0, 10);
    case "All rows in the view": return viewIds;
    // a row already queued or running is out of date only until that run writes it; a row with a suggestion waits for a
    // person to accept or reject it (a new run would pay again and overwrite it)
    case "Rows that are out of date": return viewIds.filter((id) => !!cell(id)?.stale && !inFlight(cell(id)) && !cell(id)?.suggestion);
    case "Rows that failed": return viewIds.filter((id) => cell(id)?.run?.status === "failed");
  }
}

// The confirm line names the model by its OpenRouter id without the provider: "anthropic/claude-sonnet-5.5" reads "claude-sonnet-5.5".
export const modelName = (id: string | undefined) => (id ?? "").split("/").pop()!;

// Step settings saved in the app wait for Claude Code to pull them into the campaign file.
export const waitingTitle = (by: string) => `Saved by ${by}. Claude Code pulls it into the campaign file at its next session.`;

// The toast when a run ends. A stop reason that starts with "Stopped" is not said twice.
export function runEndLine(r: RecentRun): string {
  const counts = `${r.done} done, ${r.failed} failed.`;
  if (r.status !== "stopped") return `Email ${r.step}: ${counts}`;
  const reason = (r.stopReason ?? "").trim().replace(/\.$/, "");
  const tail = !reason ? "" : reason.startsWith("Stopped: ") ? `: ${reason.slice(9)}` : reason.startsWith("Stopped ") ? ` ${reason.slice(8)}` : `: ${reason}`;
  return `Email ${r.step} stopped${tail}. ${counts}`;
}
