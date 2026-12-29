"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DEFAULT_PERIOD, PERIODS, type CostFilter } from "@/lib/cost";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string };

// One row of filters above the page. They live in the URL, so a filtered view can be bookmarked or shared.
// While the new numbers load, the old ones stay on screen, dimmed (no skeleton, no jump).
export function CostFilters({ filter, campaigns, stages, providers, children }: {
  filter: CostFilter; campaigns: Option[]; stages: Option[]; providers: Option[]; children: React.ReactNode;
}) {
  const router = useRouter(), path = usePathname(), params = useSearchParams();
  const [pending, start] = useTransition();
  const href = (set: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(set)) if (v) p.set(k, v); else p.delete(k);
    const q = p.toString();
    return q ? `${path}?${q}` : path;
  };
  const go = (set: Record<string, string | null>) => start(() => router.push(href(set), { scroll: false }));
  const any = filter.period !== DEFAULT_PERIOD || filter.campaign || filter.stage || filter.provider;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-6 pb-5">
        <div className="flex max-w-full overflow-x-auto rounded-lg bg-surface-2 p-0.5 shadow-1" role="group" aria-label="Period">
          {PERIODS.map((p) => (
            <Link key={p.id} href={href({ period: p.id === DEFAULT_PERIOD ? null : p.id, from: null, to: null })} scroll={false}
                  onClick={(e) => { e.preventDefault(); go({ period: p.id === DEFAULT_PERIOD ? null : p.id, from: null, to: null }); }}
                  aria-current={filter.period === p.id ? "true" : undefined}
                  className={cn("weight-stable shrink-0 rounded-md px-2.5 whitespace-nowrap py-1 text-sm text-muted-foreground transition-colors duration-(--fast) hover:text-foreground",
                    filter.period === p.id && "bg-surface-3 font-[550] text-foreground shadow-2")}>
              {p.label}
            </Link>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          From
          <Input type="date" value={filter.from ?? ""} max={filter.to ?? undefined} className="h-8 w-[8.75rem]"
                 onChange={(e) => go({ from: e.target.value || null, to: filter.to, period: null })} />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          To
          <Input type="date" value={filter.to ?? ""} min={filter.from ?? undefined} className="h-8 w-[8.75rem]"
                 onChange={(e) => go({ to: e.target.value || null, from: filter.from, period: null })} />
        </label>
        <Pick label="Campaign" all="All campaigns" value={filter.campaign} options={campaigns} onChange={(v) => go({ campaign: v })} />
        <Pick label="Stage" all="All stages" value={filter.stage} options={stages} onChange={(v) => go({ stage: v })} />
        <Pick label="Provider" all="All providers" value={filter.provider} options={providers} onChange={(v) => go({ provider: v })} />
        {any ? (
          <button type="button" onClick={() => start(() => router.push(path, { scroll: false }))}
                  className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-hover hover:text-foreground">Clear filters</button>
        ) : null}
      </div>
      <div className={cn("transition-opacity duration-(--moderate)", pending && "pointer-events-none opacity-50")} aria-busy={pending}>
        {children}
      </div>
    </>
  );
}

function Pick({ label, all, value, options, onChange }: {
  label: string; all: string; value: string | null; options: Option[]; onChange: (v: string | null) => void;
}) {
  return (
    <Select value={value ?? "*"} onValueChange={(v) => onChange(v === "*" ? null : v)}>
      <SelectTrigger aria-label={label} className={cn("h-8", value && "border-foreground/30 font-[550]")}><SelectValue /></SelectTrigger>
      <SelectContent position="popper" align="start">
        <SelectItem value="*">{all}</SelectItem>
        {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
