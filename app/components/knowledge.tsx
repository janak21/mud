import Link from "next/link";
import { CompanyLogo } from "@/components/company-logo";
import { FluidHover } from "@/components/fluid-hover";
import { AgentIcon, KNOWLEDGE_ICONS, OpenLinkIcon, SkillIcon } from "@/components/icons";
import { Disclosure } from "@/components/panel/sections";
import { PersonaBadge } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { characterName, KNOWLEDGE_GROUPS, proofGroups, proofTag, sourceLink, voiceStructure, type KnowledgeProof, type KnowledgeSection, type KnowledgeTag } from "@/lib/knowledge";
import type { VoiceRules } from "@/lib/qa";
import type { Skill } from "@/lib/skills";
import { cn } from "@/lib/utils";

const BLOCK = "border-t border-hairline px-6 py-5";
const Heading = ({ children }: { children: React.ReactNode }) => <h3 className="font-[550]">{children}</h3>;

// The list of pages, grouped by the question each one answers. A page that lives elsewhere in the app links there.
export function KnowledgeNav({ current, drafts, counts }: { current: string; drafts: Set<string>; counts: Record<string, number> }) {
  return (
    <nav aria-label="Knowledge" className="w-48 shrink-0 md:sticky md:top-2 md:self-start max-md:w-auto">
      <FluidHover className="space-y-4 max-md:flex max-md:flex-wrap max-md:gap-1 max-md:space-y-0">
        {KNOWLEDGE_GROUPS.map((g) => (
          <div key={g.name} className="space-y-px max-md:contents">
            <p className="px-2 pb-1 text-xs text-faint max-md:hidden">{g.name}</p>
            {g.pages.map((p) => {
              const Icon = KNOWLEDGE_ICONS[p.slug];
              return (
                <Link key={p.slug} href={p.href ?? `/knowledge/${p.slug}`} data-fluid-item aria-current={p.slug === current ? "page" : undefined}
                      className={cn("relative flex h-8 items-center gap-2 rounded-lg px-2 text-sm transition-colors duration-(--fast) max-md:shrink-0 max-md:whitespace-nowrap",
                        p.slug === current ? "bg-selected font-[550] text-foreground" : "text-muted-foreground hover:text-foreground")}>
                  <Icon className="size-4 shrink-0" />
                  <span className="weight-stable truncate" data-label={p.title}><span>{p.title}</span></span>
                  <span className="ml-auto flex items-center max-md:hidden">
                    {drafts.has(p.slug) ? <Badge variant="amber">Draft</Badge>
                      : p.href ? <OpenLinkIcon className="size-3.5 text-faint" />
                      : counts[p.slug] ? <span className="num text-xs font-normal text-faint">{counts[p.slug]}</span> : null}
                  </span>
                </Link>
              );
            })}
          </div>
        ))}
      </FluidHover>
    </nav>
  );
}

export function KnowledgeHead({ title, logo, draft, questions, updated }: { title: string; logo?: React.ReactNode; draft: boolean; questions: number; updated?: string }) {
  return (
    <header className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-6 pt-5 pb-4">
      {logo}
      <h2 className="text-base font-semibold tracking-[-0.02em]">{title}</h2>
      {draft ? <Badge variant="amber" title="Claude wrote this from the sources shown. The client owner has not confirmed it yet.">Draft</Badge> : null}
      {questions ? <a href="#to-confirm" className="num text-xs text-muted-foreground transition-colors duration-(--fast) hover:text-foreground">{questions} to confirm</a> : null}
      {updated ? <span className="num ml-auto text-xs text-faint">Updated {updated}</span> : null}
    </header>
  );
}

function Source({ source }: { source: string }) {
  const { label, href } = sourceLink(source);
  const text = "shrink-0 truncate text-xs text-faint max-sm:max-w-40";
  return href
    ? <a href={href} target="_blank" rel="noreferrer" title={href} className={cn(text, "transition-colors duration-(--fast) hover:text-foreground")}>{label}</a>
    : <span title={source} className={text}>{label}</span>;
}

// A page's facts: quiet labels, loud values, and where each block came from. `leads` adds the pains a persona leads on.
export function Sections({ sections, leads }: { sections: KnowledgeSection[]; leads?: Record<string, string[]> }) {
  return sections.map((s, i) => (
    <section key={s.heading ?? s.persona ?? i} className={BLOCK}>
      {s.heading || s.persona || s.source ? (
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-baseline gap-2">
            {s.persona ? <PersonaBadge value={s.persona} /> : <Heading>{s.heading}</Heading>}
            {s.note ? <span className="num shrink-0 text-xs text-faint">{s.note}</span> : null}
          </div>
          {s.source ? <Source source={s.source} /> : null}
        </div>
      ) : null}
      {s.items.some((item) => item.label) ? (
        <dl className="mt-3 grid grid-cols-[9.25rem_minmax(0,1fr)] gap-x-4 gap-y-2 leading-[1.375rem] max-sm:grid-cols-1 max-sm:gap-y-0">
          {s.items.map((item) => (
            <div key={`${item.label}:${item.text}`} className="contents">
              <dt className="text-muted-foreground max-sm:mt-2">{item.label}</dt>
              <dd className="max-w-[68ch]">
                {item.text}
                {item.tags?.length ? <Tags tags={item.tags} spaced={!!item.text} /> : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className={cn("max-w-[68ch] space-y-1.5 leading-[1.375rem]", (s.heading || s.persona || s.source) && "mt-2")}>
          {s.items.map((item) => <p key={item.text}>{item.text}</p>)}
        </div>
      )}
      {s.persona && leads?.[s.persona]?.length ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-muted-foreground">Leads on</span>
          {leads[s.persona].map((pain) => <Badge key={pain} variant="grey">{pain}</Badge>)}
        </div>
      ) : null}
      {s.example ? (
        <div className="mt-3">
          <Disclosure label={`Example email: ${s.example.company}`}>
            <div className="max-w-[68ch] leading-[1.375rem]">
              {s.example.subject ? <p className="mb-2 font-[550]">{s.example.subject}</p> : null}
              <p className="wrap-anywhere whitespace-pre-line">{s.example.body}</p>
            </div>
          </Disclosure>
        </div>
      ) : null}
    </section>
  ));
}

function Tags({ tags, spaced }: { tags: KnowledgeTag[]; spaced: boolean }) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", spaced && "mt-1.5")}>
      {tags.map((t) => t.href
        ? <Link key={t.label} href={t.href} className="rounded-md transition-opacity duration-(--fast) hover:opacity-75"><Badge variant={t.variant ?? "grey"} className="num">{t.label}</Badge></Link>
        : <Badge key={t.label} variant={t.variant ?? "grey"} className="num">{t.label}</Badge>)}
    </div>
  );
}

// What nobody has written down yet, so a gap reads as a gap and never as a fact.
export function Questions({ questions }: { questions: string[] }) {
  if (!questions.length) return null;
  return (
    <section id="to-confirm" className={cn(BLOCK, "scroll-mt-4")}>
      <Heading>To confirm</Heading>
      <ul className="mt-3 max-w-[68ch] space-y-2 leading-[1.375rem]">
        {questions.map((q) => <li key={q} className="flex gap-2.5"><span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-warning" />{q}</li>)}
      </ul>
    </section>
  );
}

export function ProofList({ proofs, domains, campaigns, painNames }: {
  proofs: KnowledgeProof[]; domains: Map<string, string>; campaigns: { name: string; approved: string[] }[]; painNames: Map<number, string>;
}) {
  return proofGroups(proofs, domains).map((g) => (
    <section key={g.customer} className={BLOCK}>
      <div className="flex items-center gap-2.5">
        <CompanyLogo name={g.customer} domain={g.domain} />
        <Heading>{g.customer}</Heading>
      </div>
      <ul className="mt-3 space-y-4">
        {g.proofs.map((p) => {
          const tag = proofTag(p, campaigns);
          const pains = (p.pains ?? []).map((id) => painNames.get(id)).filter(Boolean).join(" · ");
          return (
            <li key={p.proof_id}>
              {/* a proof line is used word for word, so it is shown word for word */}
              <p className="max-w-[68ch] leading-[1.375rem]">{p.line}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                <Badge variant={tag.variant} title={tag.title}>{tag.label}</Badge>
                {p.reply_only ? <Badge variant="grey">Replies only</Badge> : null}
                {p.is_fallback ? <Badge variant="grey">Fallback</Badge> : null}
                {pains ? <span className="text-xs text-muted-foreground">{pains}</span> : null}
                <span title={p.source ?? undefined} className="ml-auto font-mono text-xs text-faint max-sm:ml-0">{p.proof_id}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  ));
}

// What Claude Code can do here: how each thing starts, what it does, its steps, and the instructions it follows, word for word.
export function SkillList({ skills }: { skills: Skill[] }) {
  if (!skills.length) return <p className="border-t border-hairline px-6 py-5 text-muted-foreground">No skills found in this build.</p>;
  return skills.map((s) => {
    const Icon = s.start ? SkillIcon : AgentIcon;
    return (
      <section key={s.file} className={BLOCK}>
        <div className="flex items-center gap-2">
          <Icon className="size-4 shrink-0 text-muted-foreground" />
          <Heading>{s.title}</Heading>
          {s.byHand ? <Badge variant="grey">You start it</Badge> : <Badge variant="violet">Claude starts it</Badge>}
          <span title={s.file} className="ml-auto truncate text-xs text-faint max-sm:hidden">{s.file.replace(".claude/", "")}</span>
        </div>
        {s.start ? <p className="mt-2 font-mono text-xs wrap-anywhere text-muted-foreground">{s.start}</p> : null}
        <p className="mt-2 max-w-[68ch] leading-[1.375rem] wrap-anywhere">{s.description}</p>
        {s.steps.length ? <ol className="mt-3 flex flex-wrap gap-1.5">{s.steps.map((step) => <li key={step}><Badge variant="grey">{step}</Badge></li>)}</ol> : null}
        <div className="mt-3">
          <Disclosure label="Full instructions">
            <pre className="max-w-[68ch] font-mono text-xs leading-5 wrap-anywhere whitespace-pre-wrap text-muted-foreground">{s.body}</pre>
          </Disclosure>
        </div>
      </section>
    );
  });
}

const SCOPE: Record<string, string> = { all_outbound: "All outreach", cold_only: "Cold only" };
export function NeverContact({ rows }: { rows: { domain: string; company: string; scope: string; reason: string | null; verified: boolean }[] }) {
  return (
    <div className="border-t border-hairline px-3 py-2">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Company</TableHead><TableHead className="max-sm:hidden">Domain</TableHead><TableHead className="w-28 max-sm:hidden">Scope</TableHead>
            <TableHead className="max-sm:hidden">Why</TableHead><TableHead className="w-28">Checked</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.domain}>
              <TableCell><span className="flex min-w-0 items-center gap-2"><CompanyLogo name={r.company} domain={r.domain} /><span className="truncate font-[550]">{r.company}</span></span></TableCell>
              <TableCell className="truncate text-muted-foreground max-sm:hidden">{r.domain}</TableCell>
              <TableCell className="text-muted-foreground max-sm:hidden">{SCOPE[r.scope] ?? r.scope}</TableCell>
              <TableCell className="whitespace-normal text-muted-foreground max-sm:hidden">{r.reason}</TableCell>
              <TableCell>{r.verified ? <Badge variant="green">Verified</Badge> : <Badge variant="amber">Not verified</Badge>}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const Chips = ({ heading, values }: { heading: string; values: string[] }) => (
  <section className={BLOCK}>
    <Heading>{heading}</Heading>
    <div className="mt-3 flex flex-wrap gap-1.5">{values.map((v) => <Badge key={v} variant="grey">{v}</Badge>)}</div>
  </section>
);

const CAPS: Record<string, string> = { email: "Email", linkedin_dm: "LinkedIn DM" };
// The rules the QA step checks on every draft, read from the same file.
export function VoiceView({ rules }: { rules: VoiceRules }) {
  return (
    <>
      <Sections sections={[{ heading: "How it reads", source: "voice_rules.yaml", items: voiceStructure(rules.structure).map((text) => ({ text })) }]} />
      <Chips heading="Banned words" values={rules.banned_words} />
      <Chips heading="Banned phrases" values={rules.banned_phrases} />
      <Chips heading="Banned customers" values={rules.banned_customers} />
      <Chips heading="Banned characters" values={rules.banned_characters.map(characterName)} />
      <Sections sections={[
        { heading: "Spelling", items: rules.banned_patterns.map((p) => ({ text: p.reason })) },
        { heading: "Word limits unless a campaign sets its own", items: Object.entries(rules.default_word_caps).map(([k, v]) => ({ label: CAPS[k] ?? k, text: `${v} words` })) },
      ]} />
    </>
  );
}
