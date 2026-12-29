import { describe, expect, it, vi } from "vitest";
import { applyRunDelta, live, mergeRows } from "@/lib/live";
import type { RunView } from "@/lib/run-view";

type R = { id: string; v: number };
const id = (r: R) => r.id;

describe("mergeRows", () => {
  it("replaces changed rows in place, appends new ones and drops gone ones", () => {
    const prev = [{ id: "a", v: 1 }, { id: "b", v: 1 }, { id: "c", v: 1 }];
    const out = mergeRows(prev, [{ id: "b", v: 2 }, { id: "d", v: 1 }], ["c"], id);
    expect(out).toEqual([{ id: "a", v: 1 }, { id: "b", v: 2 }, { id: "d", v: 1 }]);
    expect(out[0]).toBe(prev[0]); // untouched rows keep their object, so the grid leaves them alone
  });
  it("returns the same array when nothing changed", () => {
    const prev = [{ id: "a", v: 1 }];
    expect(mergeRows(prev, [], [], id)).toBe(prev);
  });
});

describe("applyRunDelta", () => {
  const view: RunView = {
    active: [], recent: [], steps: [], waiting: null, at: "t0",
    cells: { "c1:1": { draftId: "d1", subject: "S", body: "Old", stale: true, suggestion: false, qaOk: true, run: null } },
  };
  it("keeps a cell's text when only its run changed, and takes new text from a draft patch", () => {
    const run = { runId: "r", status: "running", outcome: null, error: null };
    const v = applyRunDelta(view, { active: [], recent: [], steps: [], waiting: null, at: "t1", patch: { "c1:1": { run }, "c2:1": { body: "New", subject: null, stale: false, suggestion: false, qaOk: true } } });
    expect(v.cells["c1:1"]).toMatchObject({ body: "Old", stale: true, run });
    expect(v.cells["c2:1"]).toMatchObject({ body: "New", run: null });
    expect(v.at).toBe("t1");
    expect(view.cells["c1:1"].run).toBeNull(); // the old view is not changed
  });
});

describe("live", () => {
  it("tells the open sheet and panel, or falls back to a full refresh when no sheet listens", () => {
    const full = vi.fn(), rows = vi.fn(), panel = vi.fn();
    live.setFallback(full);
    const offPanel = live.onPanel(panel);
    live.changed();
    expect(full).toHaveBeenCalledTimes(1);
    expect(panel).not.toHaveBeenCalled();
    const offRows = live.onRows(rows);
    live.changed();
    expect(rows).toHaveBeenCalledTimes(1);
    expect(panel).toHaveBeenCalledTimes(1);
    expect(full).toHaveBeenCalledTimes(1);
    offRows(); offPanel();
  });
});
