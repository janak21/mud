import { describe, expect, it } from "vitest";
import { buildRunView, cellKey } from "@/lib/run-view";
import { recipeHash } from "@/lib/recipe";

const steps = [{ step: 1, structure: "S1", word_cap: 90 }, { step: 2, structure: "S2", word_cap: 40 }];
describe("buildRunView", () => {
  const v = buildRunView({
    steps,
    drafts: [
      { draft_id: "d-a1", company_id: "a", step: 1, subject: "Sub", body: "Body", qa_passed: true, suggested_at: null, recipe_hash: recipeHash(steps[0]) },
      { draft_id: "d-a2", company_id: "a", step: 2, subject: null, body: "B2", qa_passed: false, suggested_at: "2026-10-11", recipe_hash: "old" },
    ],
    cellRuns: [{ run_id: "r1", company_id: "a", step: 2, status: "failed", outcome: null, error: "QA still fails: x" }],
    active: [],
    waiting: { by: "ana@example.com" },
  });
  it("a draft under the current settings is not out of date", () => expect(v.cells[cellKey("a", 1)]).toMatchObject({ subject: "Sub", stale: false, qaOk: true, run: null }));
  it("an older hash is out of date, with its suggestion, QA and last run", () =>
    expect(v.cells[cellKey("a", 2)]).toEqual({ draftId: "d-a2", subject: null, body: "B2", stale: true, suggestion: true, qaOk: false, run: { runId: "r1", status: "failed", outcome: null, error: "QA still fails: x" } }));
  it("passes finished runs through, none when not given", () => {
    const recent = [{ runId: "r1", step: 1, status: "stopped", done: 2, failed: 1, total: 5, stopReason: "Stopped: budget cap reached", finishedAt: "2026-10-11T10:00:00Z" }];
    expect(buildRunView({ steps, drafts: [], cellRuns: [], active: [], recent }).recent).toEqual(recent);
    expect(v.recent).toEqual([]);
  });
  it("passes the waiting stamp through, null when nothing waits", () => {
    expect(v.waiting).toEqual({ by: "ana@example.com" });
    expect(buildRunView({ steps, drafts: [], cellRuns: [], active: [] }).waiting).toBeNull();
  });
  it("a draft with no hash (written before runs existed) is not out of date", () => {
    const w = buildRunView({ steps, drafts: [{ draft_id: "d-b1", company_id: "b", step: 1, subject: "S", body: "B", qa_passed: true, suggested_at: null, recipe_hash: null }], cellRuns: [], active: [] });
    expect(w.cells[cellKey("b", 1)].stale).toBe(false);
  });
});
