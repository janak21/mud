import Link from "next/link";
import { NextIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { pct, PROVIDERS, shows, STAGES, usd, type ClientCost, type EndpointCost, type Share } from "@/lib/cost";

// The Cost page's charts: plain SVG and CSS, no chart library. Colours come from the --viz-* tokens in a fixed order per
// entity (a stage or provider keeps its colour whatever the filters show); grey is spend that bought nothing, and red is
// only ever spend on a real error.
// Every value a hover shows is also printed in a legend or a table, so nothing hides behind the pointer.

// Pipeline order intake, scrape, draft, contacts: every pair that sits side by side in a stack or donut passes the
// colour-blind and normal-vision checks. shortcut: draft (violet) beside intake (blue) fails, which only happens in the
// donut when contacts is filtered out; the legend carries the names and values then.
const STAGE_SLOT: Record<string, number> = { intake: 1, scrape: 2, draft: 7, contacts: 3 };
const PROVIDER_SLOTS = [7, 6, 5, 4];
export const stageColor = (s: string) => (STAGE_SLOT[s] ? `var(--viz-${STAGE_SLOT[s]})` : "var(--viz-grey)");
// shortcut: a provider outside PROVIDERS shares slot 5; add it to PROVIDERS when a third provider shows up.
export const providerColor = (p: string) => {
  const i = PROVIDERS.indexOf(p);
  return `var(--viz-${PROVIDER_SLOTS[i < 0 ? 2 : i]})`;
};
export const CHANNEL_COLOR = { Email: "var(--viz-cocoa)", LinkedIn: "var(--viz-stone)" } as const;
export const label = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayLabel = (iso: string, year = false) =>
  `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}${year ? ` ${iso.slice(0, 4)}` : ""}`;

export const monthLabel = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1];

const cumsum = (xs: number[]) => xs.reduce<number[]>((acc, x) => [...acc, (acc.at(-1) ?? 0) + x], []);

function niceMax(v: number) {
  if (v <= 0) return 1;
  const e = 10 ** Math.floor(Math.log10(v)), m = v / e;
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => m <= x) ?? 10) * e;
}

export function Card({ title, note, open, className, children }: { title: string; note?: string; open?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("min-w-0 rounded-xl bg-surface-3 p-5 shadow-2", className)}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-base font-semibold">{title}</h2>
        <div className="flex items-baseline gap-3">
          {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
          {open ? <Link href={open} className="inline-flex items-center gap-0.5 text-xs text-muted-foreground transition-colors duration-(--fast) hover:text-foreground">Open<NextIcon className="size-3" /></Link> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

// A hover/focus card above a mark. Values lead, names follow.
function Tip({ right, children }: { right?: boolean; children: React.ReactNode }) {
  return (
    <span className={cn("pointer-events-none absolute bottom-full z-20 mb-2 hidden min-w-40 rounded-lg bg-popover p-2.5 text-xs whitespace-nowrap shadow-5 group-hover:block group-focus:block",
      right ? "right-0" : "left-0")}>
      {children}
    </span>
  );
}

function TipRow({ color, name, value, strong }: { color?: string; name: string; value: string; strong?: boolean }) {
  return (
    <span className="flex items-center gap-2 py-0.5">
      {color ? <span className="h-0.5 w-3 rounded-full" style={{ background: color }} /> : null}
      <span className={cn("num", strong ? "font-semibold text-foreground" : "text-foreground")}>{value}</span>
      <span className="text-muted-foreground">{name}</span>
    </span>
  );
}

export function Legend({ items }: { items: { name: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((i) => (
        <li key={i.name} className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: i.color }} />{i.name}</li>
      ))}
    </ul>
  );
}

// Spend per day (or week), stacked by stage, with a running total in every hover.
export function SpendOverTime({ series }: { series: ClientCost["series"] }) {
  const pts = series.points;
  if (!pts.length) return <p className="py-10 text-center text-muted-foreground">No spend in this period.</p>;
  const max = niceMax(Math.max(...pts.map((p) => p.spend)));
  const stages = STAGES.filter((s) => pts.some((p) => p.byStage[s]));
  const every = Math.ceil(pts.length / 12);
  const running = cumsum(pts.map((p) => p.spend));
  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        <div className="num flex h-52 flex-col justify-between pb-6 text-right text-xs text-muted-foreground">
          <span>{usd(max)}</span><span>{usd(max / 2)}</span><span>$0</span>
        </div>
        <div className="relative min-w-0 flex-1">
          <div className="pointer-events-none absolute inset-x-0 top-[0.4375rem] bottom-[1.9375rem] flex flex-col justify-between">
            <span className="border-t border-border" /><span className="border-t border-border" /><span className="border-t border-foreground/20" />
          </div>
          <ol className="relative flex h-52 items-end gap-1" aria-label={`Spend per ${series.grain}`}>
            {pts.map((p, i) => {
              const when = series.grain === "day" ? dayLabel(p.key, true) : `Week of ${dayLabel(p.key, true)}`;
              return (
                <li key={p.key} tabIndex={0} className="group relative isolate flex h-full min-w-2 flex-1 flex-col items-center justify-end outline-none">
                  <span className="sr-only">{`${when}: ${usd(p.spend)}`}</span>
                  <span className="flex h-[calc(100%-1.5rem)] w-full max-w-10 flex-col-reverse gap-[0.125rem] rounded-t-[4px]">
                    {stages.filter((s) => p.byStage[s]).map((s, j, arr) => (
                      <span key={s} className={cn("w-full transition-opacity duration-(--fast) group-hover:opacity-85", j === arr.length - 1 && "rounded-t-[4px]")}
                            style={{ height: `${Math.max(((p.byStage[s] ?? 0) / max) * 100, 1)}%`, background: stageColor(s) }} />
                    ))}
                  </span>
                  <span className="num mt-2 h-4 text-xs text-muted-foreground group-hover:text-foreground">{i % every === 0 ? dayLabel(p.key) : ""}</span>
                  <span className="absolute inset-x-0 top-0 bottom-6 -z-10 rounded-md group-hover:bg-hover group-focus-visible:bg-hover group-focus-visible:ring-2 group-focus-visible:ring-ring/50" />
                  <Tip right={i > pts.length / 2}>
                    <span className="mb-1 block font-semibold text-foreground">{when}</span>
                    <TipRow name="spent" value={usd(p.spend)} strong />
                    {stages.filter((s) => p.byStage[s]).map((s) => <TipRow key={s} color={stageColor(s)} name={label(s)} value={usd(p.byStage[s])} />)}
                    {p.failed ? <TipRow color="var(--viz-grey)" name="bought nothing" value={usd(p.failed)} /> : null}
                    <span className="mt-1 block border-t border-border pt-1"><TipRow name="running total" value={usd(running[i])} /></span>
                  </Tip>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      <Legend items={stages.map((s) => ({ name: label(s), color: stageColor(s) }))} />
    </div>
  );
}

// Cumulative spend: the burn. Its own chart and axis (never a second axis on the bars).
export function RunningTotal({ series }: { series: ClientCost["series"] }) {
  const pts = series.points;
  if (pts.length < 2) return null;
  const cum = cumsum(pts.map((p) => p.spend)), t = cum.at(-1) ?? 0;
  const max = niceMax(t), W = 100, H = 40;
  const xy = cum.map((v, i) => [(i / (cum.length - 1)) * W, H - (v / max) * H] as const);
  const line = xy.map(([x, y]) => `${x},${y}`).join(" ");
  return (
    <div className="flex items-stretch gap-3">
      <div className="num flex h-20 flex-col justify-between text-right text-xs text-muted-foreground"><span>{usd(max)}</span><span>$0</span></div>
      <div className="relative h-20 min-w-0 flex-1">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
          <line x1="0" x2={W} y1={H} y2={H} stroke="currentColor" className="text-foreground/20" vectorEffect="non-scaling-stroke" />
          <polygon points={`0,${H} ${line} ${W},${H}`} fill="var(--viz-1)" opacity="0.12" />
          <polyline points={line} fill="none" stroke="var(--viz-1)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="num absolute -top-1 right-0 rounded bg-surface-3 px-1 text-xs font-semibold">{usd(t)}</span>
      </div>
    </div>
  );
}

// Part of the whole: a donut with a 2px gap between slices, the total in the middle, and a legend that carries every value.
export function Donut({ items, color, center }: { items: Share[]; color: (name: string) => string; center: string }) {
  if (!items.length) return <p className="py-10 text-center text-muted-foreground">No spend in this period.</p>;
  const R = 15.915, C = 2 * Math.PI * R, gap = items.length > 1 ? 0.6 : 0;
  const starts = cumsum([0, ...items.map((i) => i.share * C)]);
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative size-40 shrink-0">
        <svg viewBox="0 0 42 42" className="size-full -rotate-90 [&:hover_circle]:opacity-40" role="img" aria-label={items.map((i) => `${label(i.name)} ${pct(i.share)}`).join(", ")}>
          <circle cx="21" cy="21" r={R} fill="none" stroke="var(--active)" strokeWidth="6" />
          {items.map((i, n) => {
            const len = Math.max(i.share * C - gap, 0.01), off = starts[n];
            return (
              <circle key={i.name} cx="21" cy="21" r={R} fill="none" stroke={color(i.name)} strokeWidth="6"
                      strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} className="transition-opacity duration-(--fast) hover:opacity-100!">
                <title>{`${label(i.name)}: ${usd(i.spend)} (${pct(i.share)})`}</title>
              </circle>
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="num text-lg font-semibold tracking-[-0.01em]">{center}</span>
          <span className="text-xs text-muted-foreground">total</span>
        </div>
      </div>
      <ul className="min-w-40 flex-1 space-y-2">
        {items.map((i) => (
          <li key={i.name} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: color(i.name) }} />
            <span className="flex-1">{label(i.name)}</span>
            <span className="num font-[550]">{usd(i.spend)}</span>
            <span className="num w-10 text-right text-muted-foreground">{pct(i.share)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// What the money bought: a meter of spend that returned data against spend on calls that returned nothing, red for the errors.
export function WasteMeter({ data, failed, errored }: { data: number; failed: number; errored: number }) {
  const share = data ? failed / data : 0, width = (n: number) => `${(n / (data || 1)) * 100}%`;
  return (
    <div className="space-y-2">
      <div className="flex h-3 gap-[0.125rem] overflow-hidden rounded-full" role="img" aria-label={`${pct(1 - share)} returned data, ${pct(share)} bought nothing`}>
        {data - failed > 0 ? <span className="h-full rounded-l-full bg-success/70" style={{ width: width(data - failed) }} /> : null}
        {failed - errored > 0 ? <span className="h-full" style={{ width: width(failed - errored), background: "var(--viz-grey)" }} /> : null}
        {errored > 0 ? <span className="h-full rounded-r-full bg-destructive" style={{ width: width(errored) }} /> : null}
        {!data ? <span className="h-full w-full bg-active" /> : null}
      </div>
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground"><span className="num font-[550] text-foreground">{usd(data - failed)}</span> returned data</span>
        <span className="text-muted-foreground"><span className={cn("num font-[550]", shows(errored) ? "text-destructive" : "text-foreground")}>{usd(failed)}</span> bought nothing</span>
      </div>
    </div>
  );
}

// The endpoints that took the most money, as bars split into spend that returned data (stage colour), spend that bought
// nothing (grey) and spend on errors (red).
export function TopEndpoints({ endpoints, limit = 8 }: { endpoints: EndpointCost[]; limit?: number }) {
  if (!endpoints.length) return <p className="py-10 text-center text-muted-foreground">No spend in this period.</p>;
  const top = endpoints.slice(0, limit), max = top[0].spend || 1;
  return (
    <ul className="space-y-3">
      {top.map((e) => (
        <li key={`${e.stage}/${e.provider}/${e.endpoint}`} tabIndex={0} className="group relative outline-none">
          <div className="mb-1 flex flex-wrap items-baseline gap-x-2 text-xs sm:flex-nowrap">
            <span className="min-w-0 basis-full truncate font-mono text-foreground sm:basis-auto" title={e.endpoint}>{e.endpoint}</span>
            <span className="shrink-0 text-muted-foreground">{label(e.stage)} · {label(e.provider)}</span>
            {shows(e.failed) ? <span className={cn("num ml-auto shrink-0", shows(e.errored) ? "text-destructive" : "text-muted-foreground")}>{usd(e.failed)} bought nothing</span> : null}
            <span className={cn("num shrink-0 font-[550]", !shows(e.failed) && "ml-auto")}>{usd(e.spend)}</span>
          </div>
          <div className="flex h-2.5 gap-[0.125rem] rounded-full bg-active/60 group-hover:bg-active group-focus-visible:ring-2 group-focus-visible:ring-ring/50">
            <span className="h-full rounded-l-full" style={{ width: `${((e.spend - e.failed) / max) * 100}%`, background: stageColor(e.stage) }} />
            {e.failed - e.errored > 0 ? <span className={cn("h-full", !e.errored && "rounded-r-full")} style={{ width: `${((e.failed - e.errored) / max) * 100}%`, background: "var(--viz-grey)" }} /> : null}
            {e.errored > 0 ? <span className="h-full rounded-r-full bg-destructive" style={{ width: `${(e.errored / max) * 100}%` }} /> : null}
          </div>
          <Tip>
            <span className="mb-1 block font-mono text-foreground">{e.endpoint}</span>
            <TipRow name="spent" value={usd(e.spend)} strong />
            <TipRow color="var(--viz-grey)" name="bought nothing" value={usd(e.failed)} />
            <TipRow name={`calls, ${pct(e.successRate)} returned data`} value={String(e.calls)} />
          </Tip>
        </li>
      ))}
      {endpoints.length > limit ? <li className="text-xs text-muted-foreground">{endpoints.length - limit} more in the table below</li> : null}
    </ul>
  );
}

// A thin bar inside a table cell, sized against the largest row.
export function InlineBar({ value, max, color = "var(--viz-1)", className = "w-20" }: { value: number; max: number; color?: string; className?: string }) {
  return (
    <span className={cn("inline-block h-1.5 overflow-hidden rounded-full bg-active align-middle", className)}>
      <span className="block h-full rounded-full" style={{ width: `${max ? (value / max) * 100 : 0}%`, background: color }} />
    </span>
  );
}
