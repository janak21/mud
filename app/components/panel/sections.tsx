import { FailIcon, HistoryIcon, NextIcon, OpenLinkIcon, PassIcon, WarningIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Fragment } from "react";
import { pageOf, quoteLines, sentences, type EvidenceItem, type RevisionItem } from "@/lib/panel";

export function Section({ title, count, aside, children }: { title: string; count?: number; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-baseline gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {count !== undefined ? <span className="num text-xs text-muted-foreground">{count}</span> : null}
        {aside ? <div className="ml-auto text-xs text-muted-foreground">{aside}</div> : null}
      </div>
      {children}
    </section>
  );
}

// Label and value pairs, so the facts at the top of the panel read at a glance: quiet labels, loud values, no boxes.
export function Summary({ items }: { items: { label: string; value: React.ReactNode; hint?: string | null }[] }) {
  return (
    <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2">
      {items.map((i) => (
        <Fragment key={i.label}>
          <dt className="text-muted-foreground">{i.label}</dt>
          <dd className="min-w-0">{i.value}{i.hint ? <span className="block text-xs text-muted-foreground">{i.hint}</span> : null}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

// What is rarely needed stays one click away, closed by default.
export function Disclosure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="group/d">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-muted-foreground transition-colors duration-(--fast) hover:text-foreground [&::-webkit-details-marker]:hidden">
        <NextIcon className="size-3.5 transition-transform duration-(--fast) group-open/d:rotate-90" />{label}
      </summary>
      <div className="mt-2.5 space-y-2.5">{children}</div>
    </details>
  );
}

// The reason in one sentence. The rest of the engine's notes, and whatever the caller passes, wait under More.
export function Reasoning({ rationale, unmatched, children }: { rationale: string | null; unmatched: string | null; children?: React.ReactNode }) {
  const [lead, ...rest] = sentences(rationale);
  return (
    <div className="space-y-2">
      {lead ? <p className="max-w-[68ch] leading-[1.375rem]">{lead}</p> : <Empty>No diagnosis yet.</Empty>}
      {rest.length || unmatched || children ? (
        <Disclosure label="More">
          {children}
          {rest.length ? <div className="max-w-[68ch] space-y-2 leading-[1.375rem] text-muted-foreground">{rest.map((l, i) => <p key={i}>{l}</p>)}</div> : null}
          {unmatched ? (
            <div className="max-w-[68ch] rounded-lg bg-muted px-4 py-3 leading-[1.375rem]">
              <p className="mb-1 text-xs font-[550] text-muted-foreground">Also noticed, not in the pain library</p>
              {sentences(unmatched).map((l, i) => <p key={i}>{l}</p>)}
            </div>
          ) : null}
        </Disclosure>
      ) : null}
    </div>
  );
}

// What it shows, in plain words; the verbatim quote that proves it, its lines kept apart so a scraped table stays
// readable; then one quiet line: the page, how strong it is, and a tick when it counted. Hover has the whole quote, the
// pain and the check's note. What counted comes first.
export function EvidenceList({ items }: { items: EvidenceItem[] }) {
  if (!items.length) return <Empty>No evidence found.</Empty>;
  return (
    <ul className="divide-y divide-hairline">
      {[...items].sort((a, b) => Number(b.counted) - Number(a.counted)).map((e) => (
        <li key={e.id} className="py-3 first:pt-0 last:pb-0">
          <p className={e.counted ? "font-[550]" : "text-muted-foreground"}>{e.signal}</p>
          <blockquote className="mt-0.5 line-clamp-2 max-w-[68ch] leading-[1.3125rem] text-muted-foreground" title={e.quote.length > 120 ? e.quote : undefined}>
            {quoteLines(e.quote).map((line, i) => <Fragment key={i}>{i ? <span aria-hidden className="text-faint"> · </span> : null}{line}</Fragment>)}
          </blockquote>
          <div className="mt-1.5 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            {e.url ? (
              <a href={e.url} target="_blank" rel="noreferrer noopener" title={e.note ?? e.url}
                 className="inline-flex min-w-0 items-center gap-1 hover:text-foreground">
                <span className="truncate">{pageOf(e.url)}</span><OpenLinkIcon className="size-3 shrink-0" />
              </a>
            ) : null}
            <Badge variant={e.weight === "strong" ? "violet" : "grey"} title={e.pain}>{e.weight === "strong" ? "Strong" : "Weak"}</Badge>
            {e.counted ? <span role="img" aria-label="Counted in the score" title="Counted in the score" className="flex text-success"><PassIcon className="size-3.5" /></span> : null}
            {e.validated === false ? <Badge variant="destructive"><FailIcon />Quote not on the page</Badge> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function QaList({ errors, blocking }: { errors: string[]; blocking: string[] }) {
  return (
    <ul className="space-y-1 text-xs">
      {errors.map((e, i) => blocking.includes(e)
        ? <li key={i} className="flex gap-1.5 font-[550] text-destructive"><FailIcon className="mt-0.5 size-3.5 shrink-0" />Blocks export: {e}</li>
        : <li key={i} className="flex gap-1.5 text-warning"><WarningIcon className="mt-0.5 size-3.5 shrink-0" />{e}</li>)}
    </ul>
  );
}

const KIND: Record<string, string> = { engine: "Written by the engine", human: "Edited", suggestion_accepted: "Engine version accepted" };

export function History({ items }: { items: RevisionItem[] }) {
  if (!items.length) return null;
  return (
    <details className="group/h text-xs">
      <summary aria-label="History" title="History" className="inline-flex h-7 cursor-pointer list-none items-center gap-1 rounded-md px-1.5 text-muted-foreground transition-colors duration-(--fast) hover:bg-hover hover:text-foreground [&::-webkit-details-marker]:hidden">
        <HistoryIcon className="size-3.5" /><span className="num">{items.length}</span>
      </summary>
      <ol className="mt-3 space-y-3 border-l pl-4">
        {items.map((r, i) => (
          <li key={i} className="relative">
            <span className="absolute top-1.5 -left-[1.1875rem] size-1.5 rounded-full bg-faint" />
            <p className="text-muted-foreground">{KIND[r.kind] ?? r.kind} · {r.author} · {r.at}</p>
            {r.subject ? <p className="mt-1 font-[550]">{r.subject}</p> : null}
            <p className="mt-0.5 whitespace-pre-line leading-[1.125rem] text-foreground/80">{r.body}</p>
          </li>
        ))}
      </ol>
    </details>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground">{children}</p>;
}
