import { describe, expect, it } from "vitest";
import type { CellState } from "@/lib/run-view";
import { cellKey, cellText, idsForScope, modelName, runEndLine, stepOf, waitingTitle } from "@/lib/run-pick";

const cell = (over: Partial<CellState> = {}): CellState => ({ draftId: "d1", subject: "S", body: "Line one\nLine two", stale: false, suggestion: false, qaOk: true, run: null, ...over });
const run = (status: string) => ({ runId: "r", status, outcome: null, error: null });

describe("run-pick", () => {
  it("picks ids for each scope in view order", () => {
    const view = Array.from({ length: 12 }, (_, i) => `c${i}`);
    const cells = {
      [cellKey("c3", 1)]: cell({ stale: true }),
      [cellKey("c4", 1)]: cell({ stale: true, run: run("running") }), // being rewritten: not out of date for a new run
      [cellKey("c5", 1)]: cell({ run: run("failed") }),
      [cellKey("c8", 1)]: cell({ stale: true, suggestion: true }), // waits for a person to accept or reject the suggestion
      [cellKey("c6", 2)]: cell({ stale: true, run: run("failed") }), // another step
    };
    expect(idsForScope("First 10 rows in the view", 1, view, null, cells)).toEqual(view.slice(0, 10));
    expect(idsForScope("All rows in the view", 1, view, null, cells)).toEqual(view);
    expect(idsForScope("Rows that are out of date", 1, view, null, cells)).toEqual(["c3"]);
    expect(idsForScope("Rows that failed", 1, view, null, cells)).toEqual(["c5"]);
    expect(idsForScope("Rows that failed", 2, view, null, cells)).toEqual(["c6"]);
    expect(idsForScope("This row", 1, view, "c7", cells)).toEqual(["c7"]);
    expect(idsForScope("This row", 1, view, null, cells)).toEqual([]);
  });

  it("maps fields to steps and text", () => {
    expect([stepOf("subject1"), stepOf("email1"), stepOf("email2"), stepOf("email3"), stepOf("pain"), stepOf(undefined)]).toEqual([1, 1, 2, 3, null, null]);
    expect(cellText(cell(), "subject1")).toBe("S");
    expect(cellText(cell(), "email2")).toBe("Line one\nLine two");
    expect(cellText(undefined, "email1")).toBe("");
  });

  it("names a model for people", () => {
    expect(modelName("anthropic/claude-sonnet-5.5")).toBe("claude-sonnet-5.5");
    expect(modelName("openai/gpt-6.1-sol")).toBe("gpt-6.1-sol");
    expect(modelName("no-provider")).toBe("no-provider");
  });

  it("says how a run ended", () => {
    const r = { runId: "r", step: 2, status: "done", done: 8, failed: 1, total: 9, stopReason: null, finishedAt: "" };
    expect(runEndLine(r)).toBe("Email 2: 8 done, 1 failed.");
    expect(runEndLine({ ...r, status: "stopped", stopReason: "Stopped: budget cap reached" })).toBe("Email 2 stopped: budget cap reached. 8 done, 1 failed.");
    expect(runEndLine({ ...r, status: "stopped", stopReason: "Stopped by ana@example.com" })).toBe("Email 2 stopped by ana@example.com. 8 done, 1 failed.");
    expect(runEndLine({ ...r, status: "stopped", stopReason: "Could not queue the rows: timeout." })).toBe("Email 2 stopped: Could not queue the rows: timeout. 8 done, 1 failed.");
    expect(runEndLine({ ...r, status: "stopped", stopReason: null })).toBe("Email 2 stopped. 8 done, 1 failed.");
  });

  it("says who saved settings that wait for Claude Code", () => {
    expect(waitingTitle("ana@example.com")).toBe("Saved by ana@example.com. Claude Code pulls it into the campaign file at its next session.");
  });
});
