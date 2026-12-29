"use client";

import { useState } from "react";
import { CHANNEL_COLOR, Legend, monthLabel } from "@/components/cost-charts";
import { percent, rate, type Channel, type outreachResults, type Tally } from "@/lib/analytics";
import { cn } from "@/lib/utils";

const whole = (n: number) => n.toLocaleString("en-US");
const short = (n: number) => n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 }); // eight labels must fit a phone
const replyRate = (t: Tally) => percent(rate(t.replies, t.contacted));

const count = (name: string, key: keyof Tally, hint?: string) => ({ name, hint, of: (t: Tally) => t[key], show: (t: Tally) => whole(t[key]), mark: (t: Tally) => short(t[key]) });
const METRICS = [
  count("Contacted", "contacted", "A person on two lists counts on both"),
  count("Replies", "replies"),
  { name: "Reply rate", hint: undefined, of: (t: Tally) => rate(t.replies, t.contacted) ?? 0, show: replyRate, mark: replyRate },
  count("Positive", "positive", "Email only: LinkedIn doesn't record it"),
];

// One number at a time: the tiles pick what the bars show, so two scales never share an axis. Every bar prints its value
// and the exact figure is in its hover, because a compact label rounds.
export function OutreachChart({ data }: { data: Pick<ReturnType<typeof outreachResults>, keyof Tally | "channels" | "months"> }) {
  const [on, setOn] = useState(METRICS[0]);
  const shown: Channel[] = on.name === "Positive" ? ["Email"] : ["Email", "LinkedIn"];
  const max = Math.max(0, ...data.months.flatMap((m) => shown.map((c) => on.of(m[c]))));
  return (
    <>
      <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
        {METRICS.map((m) => (
          <button key={m.name} type="button" aria-pressed={m === on} title={m.hint} onClick={() => setOn(m)}
                  className={cn("rounded-lg px-3 py-2.5 text-left outline-none transition-colors duration-(--fast) focus-visible:ring-2 focus-visible:ring-ring/50", m === on ? "bg-selected" : "hover:bg-hover")}>
            <span className="block text-xs text-muted-foreground">{m.name}</span>
            <span className="num block text-xl font-semibold tracking-[-0.02em]">{m.show(data)}</span>
          </button>
        ))}
      </div>
      {data.months.length ? (
        <>
          <ol className="mt-5 flex h-56" aria-label={`${on.name} by month`}>
            {data.months.map((m) => (
              <li key={m.month} className="flex min-w-0 flex-1 flex-col">
                <div className="flex min-h-0 flex-1 items-end justify-center gap-0.5 border-b border-foreground/20 px-1 sm:px-6">
                  {shown.map((c) => {
                    const label = `${monthLabel(m.month)}, ${c}: ${on.show(m[c])}`, value = on.of(m[c]);
                    return (
                      <span key={c} role="img" aria-label={label} title={label} tabIndex={0}
                            className="flex h-full max-w-16 min-w-0 flex-1 flex-col items-center justify-end rounded-t-[4px] outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                        <span className="num mb-1 text-xs text-muted-foreground">{on.mark(m[c])}</span>
                        <span className="w-full rounded-t-[4px] transition-[height] duration-(--moderate) ease-spring"
                              style={{ height: `calc((100% - 20px) * ${max ? value / max : 0})`, minHeight: value ? 2 : 0, background: CHANNEL_COLOR[c] }} />
                      </span>
                    );
                  })}
                </div>
                <span className="mt-2 text-center text-xs text-muted-foreground">{monthLabel(m.month)}</span>
              </li>
            ))}
          </ol>
          <div className="mt-4"><Legend items={shown.map((c) => ({ name: `${c} ${on.show(data.channels[c])}`, color: CHANNEL_COLOR[c] }))} /></div>
        </>
      ) : <p className="py-10 text-center text-muted-foreground">No outreach recorded yet.</p>}
    </>
  );
}
