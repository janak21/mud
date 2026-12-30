"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { GridApi } from "ag-grid-community";
import { Button } from "@/components/ui/button";
import type { CellState, RunView, RunViewDelta } from "@/lib/run-view";
import { applyRunDelta, live } from "@/lib/live";
import type { Scope } from "@/lib/run-scope";
import { cellKey, idsForScope, inFlight, modelName, runEndLine } from "@/lib/run-pick";
import { previewRunAction, startRunAction, stopRunAction } from "@/app/(app)/c/[campaign]/run-actions";

type Result = { error?: string; ok?: string; cancelled?: boolean };
type Ask = { text: string; cost: string; model: string; skipped: string };
type Editing = { step: number; api: GridApi; focusedId: string | null; opened?: number };
type Runs = {
  view: RunView; models: string[]; llmReady: boolean; campaign: string;
  // the latest cell, read at call time; stable, so a grid column can hold it without being rebuilt each poll
  cellOf(companyId: string, step: number): CellState | undefined;
  // an edit typed into the grid shows at once; the save's answer (or a failed save's refresh) brings the stored text
  setCell(companyId: string, step: number, patch: Partial<CellState>): void;
  refresh(): Promise<RunView | null>;
  // preview, confirm, start: every run goes through here (cell, column menu, Edit column, bulk toolbar)
  run(step: number, companyIds: string[], scope: string, checking?: string | number): Promise<Result>;
  runScope(step: number, scope: Scope, api: GridApi, focusedId: string | null): Promise<void>;
  stop(runId: string): Promise<void>;
  editing: Editing | null; editorOpen: boolean; editColumn(e: Editing): void; closeEditor(): void;
};

const RunsContext = createContext<Runs | null>(null);
export function useRuns(): Runs {
  const c = useContext(RunsContext);
  if (!c) throw new Error("useRuns needs a RunProvider");
  return c;
}

const REACH = "Couldn't reach Mud. Try again.";
const EMPTY: Record<Scope, string> = {
  "This row": "Click a cell in the row first.",
  "First 10 rows in the view": "No rows in the view. Clear the search or a column filter.",
  "All rows in the view": "No rows in the view. Clear the search or a column filter.",
  "Rows that are out of date": "No row in the view is out of date.",
  "Rows that failed": "No row in the view failed.",
};

// The company of the grid's focused cell: "This row" in the run menus. Runs are per company, and both grids
// (a Companies row, a Contacts row) carry companyId.
export const focusedRowId = (api: GridApi) => {
  const f = api.getFocusedCell();
  return f ? (api.getDisplayedRowAtIndex(f.rowIndex)?.data as { companyId?: string } | undefined)?.companyId ?? null : null;
};

export function RunProvider({ initial, models, llmReady, campaign, children }: {
  initial: RunView; models: string[]; llmReady: boolean; campaign: string; children: React.ReactNode;
}) {
  const [view, setView] = useState(initial);
  // a server render (a save, a refresh on focus) brings newer cells: take them
  const [fromServer, setFromServer] = useState(initial);
  if (initial !== fromServer) { setFromServer(initial); setView(initial); }

  // the view as last applied, read when a poll goes out (its `at`) and when its delta comes back
  const viewRef = useRef(view);
  useEffect(() => { viewRef.current = view; }, [view]);
  const seq = useRef(0);
  // a 401 from the poll: the session ended, so polling stops and the person is told once
  const [signedOut, setSignedOut] = useState(false);
  const toldSignedOut = useRef(false);
  const refresh = useCallback(async () => {
    const n = ++seq.current;
    try {
      // only the cells changed since the view's `at` (a delta); the page's first render brought the rest
      const r = await fetch(`/c/${campaign}/runs?since=${encodeURIComponent(viewRef.current.at)}`, { cache: "no-store" });
      if (r.status === 401) {
        if (!toldSignedOut.current) toast.error("Your session ended. Sign in again to see run progress.");
        toldSignedOut.current = true;
        setSignedOut(true);
        return null;
      }
      if (!r.ok) return null;
      const d = (await r.json()) as RunViewDelta;
      // a slow older reply is dropped: the newer request asked from the same or an earlier `at`, so it holds the same changes
      if (n !== seq.current) return null;
      const v = applyRunDelta(viewRef.current, d);
      viewRef.current = v;
      setView(v);
      return v;
    } catch { return null; }
  }, [campaign]);

  // Poll every 2 seconds while a run is active or a row is still in flight (a stopped run ends the rows it started as cancelled),
  // and not while the tab is hidden. The next poll is set only after the last one answers, so a slow server never gets
  // a pile of requests.
  const rowsInFlight = useMemo(() => Object.values(view.cells).some(inFlight), [view.cells]);
  const running = !signedOut && (view.active.length > 0 || rowsInFlight);
  useEffect(() => {
    if (!running) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let live = true;
    const schedule = () => { clearTimeout(timer); if (live && !document.hidden) timer = setTimeout(tick, 2000); };
    const tick = async () => { await refresh(); schedule(); };
    const onVisibility = () => { if (document.hidden) clearTimeout(timer); else void tick(); };
    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    return () => { live = false; clearTimeout(timer); document.removeEventListener("visibilitychange", onVisibility); };
  }, [running, refresh]);

  // A save, a bulk action or a return to the tab (lib/live.ts) brings the changed cells.
  useEffect(() => live.onRows(() => { void refresh(); }), [refresh]);

  // When the last run finishes, the rest of the row (status, QA counts) catches up once: the changed rows only.
  const wasRunning = useRef(running);
  useEffect(() => {
    if (wasRunning.current && !running && !signedOut) live.changed();
    wasRunning.current = running;
  }, [running, signedOut]);

  // One toast when a run this page saw active ends; runs that ended before the page loaded are not announced. A stopped
  // run waits for the rows it had in flight, so its counts are final.
  const seenActive = useRef(new Set<string>());
  const told = useRef(new Set<string>());
  useEffect(() => {
    for (const a of view.active) seenActive.current.add(a.runId);
    for (const r of view.recent) {
      if (!seenActive.current.has(r.runId) || told.current.has(r.runId) || (r.status === "stopped" && rowsInFlight)) continue;
      told.current.add(r.runId);
      if (r.status === "stopped" || r.failed) toast.warning(runEndLine(r)); else toast.success(runEndLine(r));
    }
  }, [view, rowsInFlight]);

  // The functions below read the view through viewRef, so they stay the same across polls and the grid's columns,
  // which hold them, are not rebuilt every 2 seconds.
  const cellOf = useCallback((companyId: string, step: number) => viewRef.current.cells[cellKey(companyId, step)], []);
  const setCell = useCallback((companyId: string, step: number, patch: Partial<CellState>) => {
    const key = cellKey(companyId, step), v = viewRef.current;
    const next = { ...v, cells: { ...v.cells, [key]: { ...v.cells[key], ...patch } } };
    viewRef.current = next; // read straight back by the grid's value getter, before React renders
    setView(next);
  }, []);

  // One confirm at a time: a new one answers the old one with Cancel, so no caller waits forever.
  const [confirm, setConfirm] = useState<Ask | null>(null);
  const answer = useRef<((go: boolean) => void) | null>(null);
  const back = useRef<HTMLElement | null>(null);
  const ask = useCallback((next: Ask) => new Promise<boolean>((resolve) => {
    answer.current?.(false);
    back.current = document.activeElement as HTMLElement | null;
    answer.current = resolve;
    setConfirm(next);
  }), []);
  const reply = (go: boolean) => {
    answer.current?.(go);
    answer.current = null;
    setConfirm(null);
    back.current?.focus();
  };

  const run = useCallback<Runs["run"]>(async (step, companyIds, scope, checking) => {
    const p: Awaited<ReturnType<typeof previewRunAction>> = await previewRunAction({ campaign, step, companyIds }).catch(() => ({ error: REACH }));
    if (checking !== undefined) toast.dismiss(checking);
    if (p.error) return { error: p.error };
    if (!p.runnable) return { error: "No row in this selection can run." + (p.skipped ? ` ${p.skipped}.` : "") };
    const n = p.runnable;
    const go = await ask({ text: `Run Email ${step} on ${n} ${n === 1 ? "company" : "companies"}?`, cost: p.estimate ?? "", model: modelName(p.model), skipped: p.skipped ?? "" });
    if (!go) return { ok: "Nothing ran.", cancelled: true };
    let r: Result;
    try { r = await startRunAction({ campaign, step, companyIds, scope }); } catch { return { error: REACH }; }
    if (!r.error) void refresh();
    return r;
  }, [campaign, ask, refresh]);

  const runScope = useCallback<Runs["runScope"]>(async (step, scope, api, focusedId) => {
    // companies in view order; on the Contacts grid several rows share one company, which runs once
    const seen = new Set<string>();
    api.forEachNodeAfterFilterAndSort((n) => { const id = (n.data as { companyId?: string } | undefined)?.companyId; if (id) seen.add(id); });
    const viewIds = [...seen];
    // out of date and failed are read fresh: the cells may have moved since the last poll (or a save just now)
    const fresh = scope === "Rows that are out of date" || scope === "Rows that failed" ? await refresh() : null;
    const ids = idsForScope(scope, step, viewIds, focusedId, (fresh ?? viewRef.current).cells);
    if (!ids.length) { toast.error(EMPTY[scope]); return; }
    const t = toast.loading(`Checking ${ids.length === 1 ? "the row" : `${ids.length} rows`}…`);
    const r = await run(step, ids, scope, t);
    if (r.cancelled) return;
    if (r.error) toast.error(r.error); else toast.success(r.ok ?? "Started.");
  }, [refresh, run]);

  const stop = useCallback(async (runId: string) => {
    let r: Result;
    try { r = await stopRunAction({ campaign, runId }); } catch { r = { error: REACH }; }
    if (r.error) toast.error(r.error); else toast.success(r.ok ?? "Stopped.");
    void refresh();
  }, [campaign, refresh]);

  const [editing, setEditing] = useState<Editing | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const editColumn = useCallback((e: Editing) => { setEditing({ ...e, opened: Date.now() }); setEditorOpen(true); }, []);
  const closeEditor = useCallback(() => setEditorOpen(false), []); // keeps editing so the sheet's content stays during its exit

  const value = useMemo<Runs>(() => ({ view, models, llmReady, campaign, cellOf, setCell, refresh, run, runScope, stop, editing, editorOpen, editColumn, closeEditor }),
    [view, models, llmReady, campaign, cellOf, setCell, refresh, run, runScope, stop, editing, editorOpen, editColumn, closeEditor]);

  return (
    <RunsContext.Provider value={value}>
      {children}
      {confirm ? (
        // above the selection bar (bottom-6), which stays up while a bulk run asks
        <div role="alertdialog" aria-labelledby="run-confirm" aria-describedby="run-confirm-facts"
             onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); reply(false); } }}
             className="fixed bottom-20 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-popover py-2 pr-2 pl-4 shadow-7 animate-in fade-in-0 slide-in-from-bottom-2 duration-(--moderate) ease-spring">
          <div className="min-w-0">
            <p id="run-confirm" className="num text-sm font-[550]">{confirm.text}</p>
            <p id="run-confirm-facts" className="num flex gap-3 text-xs text-muted-foreground">
              <span title={confirm.model} className="inline-block first-letter:uppercase">{confirm.cost}</span>
              {confirm.skipped ? <span title={confirm.skipped.split(": ")[1]}>{confirm.skipped.split(":")[0]}</span> : null}
            </p>
          </div>
          <div className="ml-auto flex gap-1">
            <Button size="sm" onClick={() => reply(true)}>Run</Button>
            {/* a run costs money: focus starts on Cancel, so Enter alone never starts one */}
            <Button size="sm" variant="ghost" autoFocus onClick={() => reply(false)} title="Cancel (Esc)">Cancel</Button>
          </div>
        </div>
      ) : null}
    </RunsContext.Provider>
  );
}
