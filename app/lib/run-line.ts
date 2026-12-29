// The hover on a draft card's name: which run wrote it. Pure, so the tests need no database.
export type RunLineInput = {
  model: string; at: string | null; status: string; outcome: string | null; error: string | null; costUsd: number;
} | null;

// "2026-10-11T13:05:00Z" -> "11 Oct, 18:35" in the reader's own time zone (the card renders in the browser)
export const runTime = (iso: string, timeZone?: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone });

const OUTCOME: Record<string, string> = { replaced: "written", suggested: "sent as a suggestion", unchanged: "no change" };

export function runLine(run: RunLineInput, timeZone?: string): string {
  if (!run) return "Written by Claude Code";
  const open = run.status === "queued" || run.status === "running";
  const result = run.status === "failed" ? `failed: ${(run.error ?? "no reason given").slice(0, 120)}`
    : run.status === "cancelled" ? "cancelled" : open ? "running" : OUTCOME[run.outcome ?? ""] ?? "done";
  return ["Last run: " + run.model.replace(/^[^/]*\//, ""), run.at ? runTime(run.at, timeZone) : null, open ? null : `$${run.costUsd.toFixed(3)}`, result]
    .filter(Boolean).join(" · ");
}
