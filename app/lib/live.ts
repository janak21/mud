// What changed on the server reaches the open page without re-rendering it. After a save, a bulk action, a run's end
// or a return to the tab, callers say live.changed(): the open sheet fetches only its changed rows (app/(app)/c/[campaign]/rows),
// the run view only its changed cells, and an open side panel reloads. A page with no sheet listening (CRM, Runs) falls
// back to a full refresh. Safe in the browser.
import type { CellState, RunView, RunViewDelta } from "@/lib/run-view";

type Fn = () => void;
const rowListeners = new Set<Fn>();
const panelListeners = new Set<Fn>();
let fallback: Fn = () => {};

export const live = {
  onRows(fn: Fn) { rowListeners.add(fn); return () => { rowListeners.delete(fn); }; },
  onPanel(fn: Fn) { panelListeners.add(fn); return () => { panelListeners.delete(fn); }; },
  setFallback(fn: Fn) { fallback = fn; },
  changed() {
    if (!rowListeners.size) { fallback(); return; } // the full refresh reloads the panel too
    rowListeners.forEach((f) => f());
    panelListeners.forEach((f) => f());
  },
};

// Changed rows replace theirs in place, new ones go at the end, and rows that are gone (removed, or out of the campaign) drop.
export function mergeRows<T>(prev: T[], changed: T[], gone: string[], idOf: (r: T) => string): T[] {
  if (!changed.length && !gone.length) return prev;
  const fresh = new Map(changed.map((r) => [idOf(r), r]));
  const drop = new Set(gone);
  const out = prev.filter((r) => !drop.has(idOf(r))).map((r) => { const n = fresh.get(idOf(r)); if (n) fresh.delete(idOf(r)); return n ?? r; });
  return [...out, ...fresh.values()];
}

const EMPTY: CellState = { draftId: null, subject: null, body: null, stale: false, suggestion: false, qaOk: true, run: null };

// A poll's delta on top of the view the page has: patched cells merge field by field.
export function applyRunDelta(view: RunView, d: RunViewDelta): RunView {
  const cells = Object.keys(d.patch).length ? { ...view.cells } : view.cells;
  for (const [key, p] of Object.entries(d.patch)) cells[key] = { ...(cells[key] ?? EMPTY), ...p };
  return { active: d.active, recent: d.recent, steps: d.steps, waiting: d.waiting, at: d.at, cells };
}
