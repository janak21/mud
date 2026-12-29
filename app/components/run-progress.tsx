"use client";
import { StopIcon } from "@/components/icons";
import { useRuns } from "@/components/run-context";
import { Button } from "@/components/ui/button";

// What the campaign's email runs are doing, in the table's status bar, with Stop: one place to see and end a run, whichever
// columns are scrolled away or hidden. An email column's header marks its step with a dot.
export function RunProgress() {
  const { view: { active }, stop } = useRuns();
  return active.map((r) => {
    const done = r.done + r.failed;
    return (
      <span key={r.runId} className="flex min-w-0 items-center gap-2">
        <span className="truncate" title={`${r.done} written, ${r.failed} failed, of ${r.total}`}>Email {r.step} running</span>
        <span role="progressbar" aria-label={`Email ${r.step} progress`} aria-valuemin={0} aria-valuemax={r.total} aria-valuenow={done} className="h-1 w-24 shrink-0 overflow-hidden rounded-full bg-active max-md:hidden">
          <span className="block h-full rounded-full bg-primary transition-[width] duration-(--slow) ease-spring" style={{ width: `${r.total ? (done / r.total) * 100 : 0}%` }} />
        </span>
        <span className="num shrink-0">{done} / {r.total}</span>
        <Button size="xs" variant="ghost" onClick={() => void stop(r.runId)} title={`Stop the run on Email ${r.step}. Nothing more is written.`}><StopIcon />Stop</Button>
      </span>
    );
  });
}
