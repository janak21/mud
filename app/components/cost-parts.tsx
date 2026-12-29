import { cn } from "@/lib/utils";
import { usd } from "@/lib/cost";

// Share of calls that returned data, as a short bar: green when nearly all did, amber when many came back with nothing.
export function Rate({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span className="h-1 w-14 overflow-hidden rounded-full bg-active">
        <span className={cn("block h-full rounded-full", pct >= 90 ? "bg-success" : pct >= 60 ? "bg-foreground/40" : "bg-warning")} style={{ width: `${pct}%` }} />
      </span>
      <span className="w-9 text-right">{pct}%</span>
    </span>
  );
}

// A money amount in a table cell: tabular figures, right-aligned by the cell; red only when it is failed spend above 0.
export function Money({ value, digits = 2, failed }: { value: number | null; digits?: number; failed?: boolean }) {
  return <span className={cn("num", failed && value ? "text-destructive" : undefined)}>{usd(value, digits)}</span>;
}
