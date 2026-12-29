// What the email columns show: each company's draft per step, whether it is out of date, and its last run. Pure.
import { recipeHash, type StepSettings } from "@/lib/recipe";
import { cellKey } from "@/lib/run-pick";

export type CellRun = { runId: string; status: string; outcome: string | null; error: string | null };
// draftId: the company draft, which an edit in the grid saves (null when only a run row exists)
export type CellState = { draftId: string | null; subject: string | null; body: string | null; stale: boolean; suggestion: boolean; qaOk: boolean; run: CellRun | null };
export type ActiveRun = { runId: string; step: number; status: string; total: number; done: number; failed: number; requestedBy: string };
// A run that finished (done or stopped) in the last 10 minutes: the grid says how it ended.
export type RecentRun = { runId: string; step: number; status: string; done: number; failed: number; total: number; stopReason: string | null; finishedAt: string };
// waiting: step settings saved in the app that Claude Code has not pulled into the campaign file yet (one per campaign)
// at: the server's "as of" time; the next poll asks only for cells changed since then (RunViewDelta)
export type RunView = { active: ActiveRun[]; recent: RecentRun[]; cells: Record<string, CellState>; steps: StepSettings[]; waiting: { by: string } | null; at: string };
// What a poll returns: the small parts whole, and only the cells whose draft or run changed. A patch from a draft carries
// the text and flags; one from a run item carries only `run`, so the text the browser has stays.
export type RunViewDelta = Omit<RunView, "cells"> & { patch: Record<string, Partial<CellState>> };
type DraftRow = { draft_id: string; company_id: string; step: number; subject: string | null; body: string; qa_passed: boolean | null; suggested_at: string | null; recipe_hash: string | null };
type CellRunRow = { run_id: string; company_id: string; step: number; status: string; outcome: string | null; error: string | null };

const draftPart = (d: DraftRow, current: Map<number, string>) => ({
  draftId: d.draft_id, subject: d.subject, body: d.body,
  // no hash: written before runs existed; only a known older hash counts as out of date
  stale: d.recipe_hash !== null && d.recipe_hash !== current.get(d.step),
  suggestion: d.suggested_at !== null, qaOk: d.qa_passed !== false,
});
const runPart = (r: CellRunRow): CellRun => ({ runId: r.run_id, status: r.status, outcome: r.outcome, error: r.error });
const hashes = (steps: StepSettings[]) => new Map(steps.map((s) => [s.step, recipeHash(s)]));
export { cellKey }; // from lib/run-pick.ts, which the browser can import

type ViewInput = { steps: StepSettings[]; drafts: DraftRow[]; cellRuns: CellRunRow[]; active: ActiveRun[]; recent?: RecentRun[]; waiting?: { by: string } | null; at?: string };

export function buildRunView(input: ViewInput): RunView {
  const current = hashes(input.steps);
  const runs = new Map(input.cellRuns.map((r) => [cellKey(r.company_id, r.step), runPart(r)]));
  const cells: Record<string, CellState> = {};
  for (const d of input.drafts) {
    const key = cellKey(d.company_id, d.step);
    cells[key] = { ...draftPart(d, current), run: runs.get(key) ?? null };
  }
  for (const [key, run] of runs) cells[key] ??= { draftId: null, subject: null, body: null, stale: false, suggestion: false, qaOk: true, run };
  return { active: input.active, recent: input.recent ?? [], cells, steps: input.steps, waiting: input.waiting ?? null, at: input.at ?? "" };
}

// The poll's answer: drafts and run items changed since the last one. cellRuns holds each changed cell's newest run.
export function runViewDelta(input: ViewInput): RunViewDelta {
  const current = hashes(input.steps);
  const patch: Record<string, Partial<CellState>> = {};
  for (const d of input.drafts) patch[cellKey(d.company_id, d.step)] = draftPart(d, current);
  for (const r of input.cellRuns) { const key = cellKey(r.company_id, r.step); patch[key] = { ...patch[key], run: runPart(r) }; }
  return { active: input.active, recent: input.recent ?? [], patch, steps: input.steps, waiting: input.waiting ?? null, at: input.at ?? "" };
}
