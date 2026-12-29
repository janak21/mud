import { describe, expect, it } from "vitest";
import { resultOf, runLogRows, type RawRun, type RawRunItem } from "@/lib/run-log";

const run = (run_id: string, created_at: string): RawRun => ({ run_id, campaign_id: "spring-launch", step: 1, model: "anthropic/claude-sonnet-5.5", scope_label: "This row", requested_by: "a@x.com", created_at });
const item = (run_id: string, company_id: string, position: number, over: Partial<RawRunItem> = {}): RawRunItem => ({
  run_id, company_id, position, status: "done", outcome: "replaced", error: null, cost_usd: "0.010000", companies: { name: null, domain: `${company_id}.com` }, ...over,
});

describe("run-log", () => {
  it("names each result", () => {
    expect(resultOf("done", "replaced")).toBe("Rewritten");
    expect(resultOf("done", "suggested")).toBe("Suggestion");
    expect(resultOf("done", "unchanged")).toBe("Same text");
    expect(resultOf("failed", null)).toBe("Failed");
    expect(resultOf("cancelled", null)).toBe("Stopped");
    expect(resultOf("queued", null)).toBe("Queued");
    expect(resultOf("running", null)).toBe("Running");
  });

  it("lists the newest run first, its rows in view order, and drops items of runs not loaded", () => {
    const rows = runLogRows([run("new", "2026-10-11T10:00:00Z"), run("old", "2026-10-10T10:00:00Z")], [
      item("old", "a", 0),
      item("new", "c", 1, { status: "failed", outcome: null, error: "QA still fails" }),
      item("new", "b", 0),
      item("gone", "z", 0),
    ], { "spring-launch": "Spring launches" });
    expect(rows.map((r) => r.id)).toEqual(["new:b", "new:c", "old:a"]);
    expect(rows[1]).toMatchObject({ company: "c.com", result: "Failed", error: "QA still fails", model: "claude-sonnet-5.5", step: "Email 1", costUsd: 0.01, campaign: "Spring launches", campaignId: "spring-launch" });
  });
});
