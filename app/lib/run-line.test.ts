import { describe, expect, it } from "vitest";
import { runLine } from "@/lib/run-line";

const run = { model: "openai/gpt-6-luna", at: "2026-10-11T13:05:00Z", status: "done", outcome: "replaced", error: null, costUsd: 0.0041 };

describe("runLine", () => {
  it("says Claude Code wrote a draft with no run", () => expect(runLine(null)).toBe("Written by Claude Code"));
  it("describes a finished run without the provider prefix", () =>
    expect(runLine(run, "UTC")).toBe("Last run: gpt-6-luna · 11 Oct, 13:05 · $0.004 · written"));
  it("shows the time in the reader's zone", () => expect(runLine(run, "Asia/Kolkata")).toContain("11 Oct, 18:35"));
  it("words each outcome and status", () => {
    expect(runLine({ ...run, outcome: "suggested" })).toContain("sent as a suggestion");
    expect(runLine({ ...run, outcome: "unchanged" })).toContain("no change");
    expect(runLine({ ...run, status: "failed", error: "timeout" })).toContain("failed: timeout");
    expect(runLine({ ...run, status: "cancelled" })).toContain("cancelled");
    expect(runLine({ ...run, status: "running" }, "UTC")).toBe("Last run: gpt-6-luna · 11 Oct, 13:05 · running");
  });
});
