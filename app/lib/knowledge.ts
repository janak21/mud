// The Knowledge section: what Claude holds about the client, shown to the team. Written pages come from knowledge_pages
// (clients/<client>/config/knowledge.yaml, through the seed); the rest reads the tables and files the engine already uses, so
// a page can never drift from what a run does. Everything here is display: no stage reads it.
import { NEEDS_ATTENTION } from "@/lib/panel";

export type KnowledgeTag = { label: string; variant?: "green" | "blue" | "amber" | "red" | "grey"; href?: string };
export type KnowledgeItem = { label?: string; text?: string; tags?: KnowledgeTag[] };
export type KnowledgeExample = { company: string; subject: string | null; body: string };
export type KnowledgeSection = { heading?: string; persona?: string; source?: string; note?: string; items: KnowledgeItem[]; example?: KnowledgeExample };
export type KnowledgeBody = { domain?: string; sections?: KnowledgeSection[]; questions?: string[] };
export type KnowledgePage = { slug: string; title: string; status: string; body: KnowledgeBody; updatedAt: string };

type Entry = { slug: string; title: string; href?: string };
// A page with an href lives elsewhere in the app, so there is one copy of it.
export const KNOWLEDGE_GROUPS: { name: string; pages: Entry[] }[] = [
  { name: "Who we are", pages: [{ slug: "company", title: "Company" }, { slug: "offers", title: "Offers" }] },
  { name: "Who we sell to", pages: [{ slug: "icp", title: "ICP" }, { slug: "personas", title: "Personas" }, { slug: "never-contact", title: "Never contact" }] },
  { name: "What we say", pages: [{ slug: "pains", title: "Pains", href: "/pains" }, { slug: "messaging", title: "Messaging" }, { slug: "proof", title: "Proof" }, { slug: "voice", title: "Voice" }, { slug: "rules", title: "Rules" }] },
  { name: "What we learned", pages: [{ slug: "learnings", title: "Learnings" }, { slug: "past-campaigns", title: "Past campaigns", href: "/analytics" }] },
  { name: "How we work", pages: [{ slug: "gtm-play", title: "GTM play" }, { slug: "skills", title: "Skills" }] },
];
export const knowledgeEntry = (slug: string) => KNOWLEDGE_GROUPS.flatMap((g) => g.pages).find((p) => p.slug === slug && !p.href);

const words = (code: string) => { const s = code.replace(/_/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); };

// A page opens as a link with its address shortened; a repo file has no address, so it reads as the file's name.
export function sourceLink(source: string): { label: string; href: string | null } {
  if (!/^https?:\/\//.test(source)) return { label: source.split("/").pop() ?? source, href: null };
  const u = new URL(source);
  return { label: `${u.host}${u.pathname}`.replace(/\/$/, ""), href: source };
}

export type KnowledgeProof = {
  proof_id: string; kind: string; customer: string; status: string; line: string; scope: string[] | null; pains: number[] | null;
  is_fallback: boolean | null; reply_only: boolean | null; source: string | null;
};
type Campaign = { name: string; approved: string[] };

// Who may use a line, by the same rules the QA step applies: a line a campaign approved names that campaign.
export function proofTag(p: KnowledgeProof, campaigns: Campaign[]): { label: string; variant: "green" | "teal" | "amber"; title?: string } {
  if (p.status === "approved") return { label: "Approved", variant: "green" };
  if (p.status === "scoped") return { label: "Scoped", variant: "teal", title: `Only in ${(p.scope ?? []).join(", ")}` };
  const using = campaigns.filter((c) => c.approved.includes(p.proof_id)).map((c) => c.name);
  return using.length ? { label: using.join(", "), variant: "teal" } : { label: "Needs approval", variant: "amber" };
}

// One block a customer, the most approved lines first, so what may ship today is at the top.
export function proofGroups(proofs: KnowledgeProof[], domains: Map<string, string>) {
  const groups = new Map<string, KnowledgeProof[]>();
  for (const p of proofs) groups.set(p.customer, [...(groups.get(p.customer) ?? []), p]);
  const approved = (list: KnowledgeProof[]) => list.filter((p) => p.status === "approved").length;
  return [...groups.entries()]
    .map(([customer, list]) => ({ customer, domain: domains.get(customer.toLowerCase()), proofs: list }))
    .sort((a, b) => approved(b.proofs) - approved(a.proofs) || a.customer.localeCompare(b.customer));
}

export function personaLeads(pains: { name: string; lead_personas: string[] | null }[]) {
  const out: Record<string, string[]> = {};
  for (const p of pains) for (const persona of p.lead_personas ?? []) (out[persona] ??= []).push(p.name);
  return out;
}

export function learningSections(rows: { learning_id: string; scope: string; learning: string }[]): KnowledgeSection[] {
  const scopes = new Map<string, KnowledgeItem[]>();
  for (const r of rows) scopes.set(r.scope, [...(scopes.get(r.scope) ?? []), { text: r.learning }]);
  return [...scopes.entries()].map(([scope, items]) => ({ heading: words(scope), source: "campaign_history.yaml", items }));
}

type CampaignConfig = {
  status?: string | null;
  list_source?: string | null;
  review_gate?: number | null;
  dedupe?: { cooldown_days?: number | null } | null;
  personas?: { route_by?: string | null } | null;
  data_provider?: { primary?: string | null } | null;
  offer?: { type?: string | null; close?: string | null } | null;
  scope?: { company_count?: number | null; contacts_per_company?: number | null } | null;
  sequence?: { step: number; channel?: string; word_cap?: number | null; structure?: string | null }[];
};
type CampaignRow = { campaign_id: string; name: string | null; sender: string | null; config: unknown };
const stepLabel = (s: NonNullable<CampaignConfig["sequence"]>[number]) => `${words(s.channel ?? "email")} ${s.step}${s.word_cap ? ` · ${s.word_cap} words` : ""}`;
const stepItems = (sequence: CampaignConfig["sequence"]): KnowledgeItem[] =>
  (sequence ?? []).filter((s) => s.structure).map((s) => ({ label: stepLabel(s), text: s.structure ?? "" }));

// What a campaign offers and sends, from the config a run reads.
export function campaignSections(campaigns: CampaignRow[]): KnowledgeSection[] {
  return campaigns.map((c) => {
    const { offer, scope, sequence } = (c.config ?? {}) as CampaignConfig;
    const items: KnowledgeItem[] = [];
    if (offer?.type) items.push({ label: "Offer", text: words(offer.type) });
    if (offer?.close) items.push({ label: "Close", text: words(offer.close) });
    if (c.sender) items.push({ label: "Sender", text: c.sender });
    if (scope?.company_count) items.push({ label: "Scope", text: `${scope.company_count} companies, ${scope.contacts_per_company ?? 0} contacts each` });
    items.push(...stepItems(sequence));
    return { heading: `In ${c.name || c.campaign_id}`, source: `${c.campaign_id}.yaml`, items };
  });
}

type MessagingPain = { pain_id: number; name: string; angle: string | null; mechanism: string | null; product_objects: string[] | null };
type MessagingDiagnosis = { campaign_id: string; company_id: string; pain_id: number | null; tier: string; score: number | null; companies: { name: string | null; domain: string } | null };
type MessagingDraft = { campaign_id: string; company_id: string; subject: string | null; body: string | null; proof_id: string | null; qa_passed: boolean | null };
const TIER_TAG: Record<string, KnowledgeTag["variant"]> = { A: "green", B: "blue", C: "grey" };
const tierTags = (rows: { tier: string }[]): KnowledgeTag[] => ["A", "B", "C"].flatMap((tier) => {
  const n = rows.filter((r) => r.tier === tier).length;
  return n ? [{ label: `Tier ${tier} · ${n}`, variant: TIER_TAG[tier] }] : [];
});
const companies = (n: number) => `${n} ${n === 1 ? "company" : "companies"}`;

// What the emails really say. Each pain in use, most companies first, with a draft that passed QA at the company it fits best.
export function messagingSections({ campaigns, pains, diagnoses, drafts, proofs }: {
  campaigns: CampaignRow[]; pains: MessagingPain[]; diagnoses: MessagingDiagnosis[]; drafts: MessagingDraft[]; proofs: { proof_id: string; line: string }[];
}): KnowledgeSection[] {
  const passed = new Map(drafts.filter((d) => d.qa_passed && d.body).map((d) => [`${d.campaign_id}:${d.company_id}`, d]));
  const best = (rows: MessagingDiagnosis[]) => {
    const top = [...rows].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).find((r) => passed.has(`${r.campaign_id}:${r.company_id}`));
    const draft = top && passed.get(`${top.campaign_id}:${top.company_id}`);
    return top && draft ? { draft, example: { company: top.companies?.name || top.companies?.domain || "Company", subject: draft.subject, body: draft.body ?? "" } } : null;
  };
  const line = new Map(proofs.map((p) => [p.proof_id, p.line]));
  const on = (id: number | null) => diagnoses.filter((d) => d.pain_id === id);

  const used = pains.filter((p) => on(p.pain_id).length).sort((a, b) => on(b.pain_id).length - on(a.pain_id).length);
  const unused = pains.filter((p) => !on(p.pain_id).length);
  const fork = on(null);
  const forkBest = best(fork);
  return [
    ...campaigns.flatMap((c): KnowledgeSection[] => {
      const items = stepItems(((c.config ?? {}) as CampaignConfig).sequence);
      return items.length ? [{ heading: `The sequence in ${c.name || c.campaign_id}`, source: `${c.campaign_id}.yaml`, items }] : [];
    }),
    ...used.map((p): KnowledgeSection => {
      const rows = on(p.pain_id), found = best(rows), proof = found?.draft.proof_id ? line.get(found.draft.proof_id) : undefined;
      const items: KnowledgeItem[] = [];
      if (p.angle) items.push({ label: "Angle", text: p.angle });
      if (p.mechanism) items.push({ label: "How it's solved", text: p.mechanism });
      if (p.product_objects?.length) items.push({ label: "Product terms", tags: p.product_objects.map((label) => ({ label: words(label) })) });
      if (proof) items.push({ label: "Proof", text: proof });
      items.push({ label: "Used on", tags: tierTags(rows) });
      return { heading: p.name, note: companies(rows.length), source: "pain_library.yaml", items, example: found?.example };
    }),
    ...(fork.length ? [{
      heading: "No clear pain", note: companies(fork.length), example: forkBest?.example,
      items: [{ label: "Message", text: "A fork email: three common walls for their stage, and they pick one. No pain is claimed" }, { label: "Used on", tags: tierTags(fork) }],
    }] : []),
    ...(unused.length ? [{ heading: "Not used yet", items: [{ label: "Pains", tags: unused.map((p) => ({ label: p.name })) }] }] : []),
  ];
}

export type PlayCounts = { statuses: { campaign_id: string; status: string }[]; tiers: { campaign_id: string; tier: string }[]; people: Record<string, number> };

// A campaign's play, start to finish, from the config a run reads. Counts open the rows they count.
export function playSections(campaigns: CampaignRow[], { statuses, tiers, people }: PlayCounts): KnowledgeSection[] {
  return campaigns.map((c) => {
    const cfg = (c.config ?? {}) as CampaignConfig;
    const count = (match: (status: string) => boolean) => statuses.filter((s) => s.campaign_id === c.campaign_id && match(s.status)).length;
    const left = count((s) => s === "EXCLUDED" || s === "DUPLICATE");
    const ready = count((s) => s === "READY_TO_SEND"), attention = count((s) => NEEDS_ATTENTION.includes(s));
    const sheet = `/c/${c.campaign_id}/companies`;
    const goal = [cfg.scope?.company_count ? { label: `Goal ${companies(cfg.scope.company_count)}` } : null, cfg.scope?.contacts_per_company ? { label: `${cfg.scope.contacts_per_company} contacts each` } : null];
    const provider = cfg.data_provider?.primary;
    const items: KnowledgeItem[] = [
      { label: "Who", text: cfg.list_source ?? undefined, tags: goal.filter((t) => t !== null) },
      { label: "Screen", text: `Never-contact list${cfg.dedupe?.cooldown_days ? `, then anyone contacted in the last ${cfg.dedupe.cooldown_days} days` : ""}`, tags: left ? [{ label: `${left} left out`, variant: "grey" }] : [] },
      { label: "Research", text: `Public pages first, then paid data${provider ? ` through ${words(provider)}` : ""} only for what a signal reads` },
      { label: "Diagnose", text: "One pain a company, proved by validated quotes", tags: tierTags(tiers.filter((t) => t.campaign_id === c.campaign_id)) },
      { label: "Message", text: "Pain, how it's solved, proof", tags: [{ label: "Open messaging", href: "/knowledge/messaging" }] },
      { label: "Reach", text: cfg.personas?.route_by === "diagnosed_pain" ? "The people who feel the diagnosed pain" : undefined, tags: [{ label: `${people[c.campaign_id] ?? 0} people`, href: `/c/${c.campaign_id}/contacts` }] },
      { label: "Sequence", tags: (cfg.sequence ?? []).map((s) => ({ label: stepLabel(s) })) },
      { label: "Offer", text: [cfg.offer?.type, cfg.offer?.close].filter((v): v is string => !!v).map(words).join(", ") || undefined },
      {
        label: "Send", text: `${c.sender ? `From ${c.sender}. ` : ""}${cfg.review_gate ? `First ${cfg.review_gate} reviewed. ` : ""}Nothing goes out without the client owner's go-ahead`,
        tags: [
          ...(ready ? [{ label: `${ready} Ready to send`, variant: "green" as const, href: `${sheet}?view=ready` }] : []),
          ...(attention ? [{ label: `${attention} Needs attention`, variant: "red" as const, href: `${sheet}?view=attention` }] : []),
        ],
      },
    ];
    return { heading: c.name || c.campaign_id, note: cfg.status ? words(cfg.status) : undefined, source: `${c.campaign_id}.yaml`, items };
  });
}

export function voiceStructure(s: {
  email_1_openers: string[]; max_questions_per_email: number; one_sentence_per_line?: boolean; no_greeting_line?: boolean; email_case?: string; linkedin_case?: string; linkedin_keep_case?: string[];
}) {
  return [
    s.one_sentence_per_line ? "One sentence per line" : null,
    s.no_greeting_line ? "No greeting line" : null,
    s.email_1_openers.length ? `Email 1 opens with ${s.email_1_openers.join(" or ")}` : null,
    s.max_questions_per_email === 1 ? "One question per email at most" : `${s.max_questions_per_email} questions per email at most`,
    s.email_case ? `Emails in ${s.email_case} case` : null,
    s.linkedin_case === "lower" ? `LinkedIn DMs in lowercase${s.linkedin_keep_case?.length ? `, except ${s.linkedin_keep_case.join(", ")}` : ""}` : null,
  ].filter((line): line is string => line !== null);
}

const CHARACTERS: Record<string, string> = { "—": "Em dash", "–": "En dash", "!": "Exclamation point" };
export const characterName = (c: string) => CHARACTERS[c] ?? c;

// The client's rules file, as sections. Only headings and bullets: the file is ours and stays that plain.
export function ruleSections(md: string): KnowledgeSection[] {
  const out: KnowledgeSection[] = [];
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (!line || (line.startsWith("# "))) continue;
    if (line.startsWith("## ")) { out.push({ heading: line.slice(3), items: [] }); continue; }
    if (!out.length) out.push({ items: [] });
    out[out.length - 1].items.push({ text: line.replace(/^- /, "").replace(/\*\*/g, "") });
  }
  return out;
}
