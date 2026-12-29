// Pure joins from Supabase rows to table rows. No I/O, so the tests need no database.
export type CompanyRow = {
  companyId: string; domain: string; name: string; status: string; statusDetail: string | null;
  tier: string | null; pain: string | null; quote: string | null; score: number | null; timing: number; leadPersona: string | null; contacts: number;
  warnings: number; suggestions: number;
};
export type ContactRow = {
  contactId: string; companyId: string; name: string; title: string | null; persona: string | null; email: string | null;
  emailStatus: string | null; linkedin: string | null; domain: string; company: string;
  subject1: string | null; body1: string | null; subject2: string | null; body2: string | null; subject3: string | null; body3: string | null;
  draftId1: string | null; draftId2: string | null; draftId3: string | null;
  qaOk: boolean; edited: boolean; suggestion: boolean;
};

type CC = { company_id: string; status: string; status_detail: string | null; priority_score: number; companies: { domain: string; name: string | null } | null };
type DX = { company_id: string; tier: string; pain_id: number | null; score: number; timing_score: number; lead_persona: string | null };
const TIER_ORDER: Record<string, number> = { A: 0, B: 1, C: 2 };
export const painLabel = (painId: number | null, names: Map<number, string>) =>
  painId !== null ? names.get(painId) ?? `Pain ${painId}` : "Fork email (no pain asserted)";

// The one sentence that best shows why a company is on the list: validated evidence for its diagnosed pain, strong first.
// Tier C asserts no pain, so it quotes nothing. Callers pass validated evidence only.
type Quote = { company_id: string; pain_id: number; weight: string; quote: string };
export function bestQuotes(evidence: Quote[], dx: { company_id: string; pain_id: number | null }[]): Record<string, string> {
  const pain = new Map(dx.map((d) => [d.company_id, d.pain_id]));
  const out: Record<string, string> = {};
  const strong = new Set<string>();
  for (const e of evidence) {
    if (pain.get(e.company_id) !== e.pain_id || strong.has(e.company_id)) continue;
    if (e.weight === "strong") { strong.add(e.company_id); out[e.company_id] = e.quote; }
    else out[e.company_id] ??= e.quote;
  }
  return out;
}

export type StatDraft = { company_id: string; contact_id: string | null; channel: string; qa_passed: boolean | null; suggested_at: string | null };
export type CompanyStats = { warnings: number; suggestions: number };
const NO_STATS: CompanyStats = { warnings: 0, suggestions: 0 };

// Per company: its own drafts with QA warnings or an engine suggestion waiting. A contact's
// copy counts on that contact's row, where it is opened and acted on, so a row never counts work it cannot show.
export function companyStats(drafts: StatDraft[]): Record<string, CompanyStats> {
  const out: Record<string, CompanyStats> = {};
  const of = (id: string) => (out[id] ??= { ...NO_STATS });
  for (const d of drafts) {
    if (d.contact_id) continue;
    const s = of(d.company_id);
    if (d.qa_passed === false) s.warnings++;
    if (d.suggested_at) s.suggestions++;
  }
  return out;
}

export function companyRows(
  cc: CC[], dx: DX[], pains: { pain_id: number; name: string }[], contactCounts: Record<string, number>, stats: Record<string, CompanyStats> = {}, quotes: Record<string, string> = {},
): CompanyRow[] {
  const byCompany = new Map(dx.map((d) => [d.company_id, d]));
  const painName = new Map(pains.map((p) => [p.pain_id, p.name]));
  const rows = cc.map((c): CompanyRow => {
    const d = byCompany.get(c.company_id);
    return {
      companyId: c.company_id, domain: c.companies?.domain ?? "?", name: c.companies?.name ?? c.companies?.domain ?? "?",
      status: c.status, statusDetail: c.status_detail,
      tier: d?.tier ?? null,
      pain: d ? painLabel(d.pain_id, painName) : null, quote: quotes[c.company_id] ?? null,
      score: d?.score ?? null, timing: d?.timing_score ?? 0, leadPersona: d?.lead_persona ?? null,
      contacts: contactCounts[c.company_id] ?? 0,
      ...(stats[c.company_id] ?? NO_STATS),
    };
  });
  return rows.sort((a, b) =>
    (TIER_ORDER[a.tier ?? ""] ?? 9) - (TIER_ORDER[b.tier ?? ""] ?? 9) || b.timing - a.timing || a.domain.localeCompare(b.domain));
}

type RawContact = {
  contact_id: string; full_name: string; title: string | null; persona: string | null; email: string | null; email_status: string | null;
  linkedin_url: string | null; company_id: string; companies: { domain: string; name: string | null } | null;
  drafts: { draft_id: string; step: number; channel: string; subject: string | null; body: string; qa_passed: boolean | null; human_edited: boolean; suggested_at: string | null }[];
};

export function contactRows(raw: RawContact[]): ContactRow[] {
  return raw.map((k) => {
    const email = k.drafts.filter((d) => d.channel === "email"); // the email columns; LinkedIn messages get their own later
    const step = (n: number) => email.find((d) => d.step === n);
    return {
      contactId: k.contact_id, companyId: k.company_id, name: k.full_name, title: k.title, persona: k.persona, email: k.email,
      emailStatus: k.email_status, linkedin: k.linkedin_url, domain: k.companies?.domain ?? "?", company: k.companies?.name ?? "?",
      subject1: step(1)?.subject ?? null, body1: step(1)?.body ?? null, subject2: step(2)?.subject ?? null, body2: step(2)?.body ?? null,
      subject3: step(3)?.subject ?? null, body3: step(3)?.body ?? null,
      draftId1: step(1)?.draft_id ?? null, draftId2: step(2)?.draft_id ?? null, draftId3: step(3)?.draft_id ?? null,
      qaOk: email.every((d) => d.qa_passed !== false),
      edited: email.some((d) => d.human_edited),
      suggestion: email.some((d) => d.suggested_at !== null),
    };
  });
}

// PostgREST returns at most max_rows (1000 on Supabase) per request and says nothing about the rest,
// so read page by page until a short page. The query must have a stable order.
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, size = 1000,
  wave = 4,
): Promise<T[]> {
  const out: T[] = [];
  const take = (r: { data: T[] | null; error: { message: string } | null }) => {
    if (r.error) throw new Error(r.error.message);
    out.push(...(r.data ?? []));
    return !r.data || r.data.length < size; // a short page is the last one
  };
  if (take(await page(0, size - 1))) return out;
  // after a full first page, ask for the next pages together: one round trip per wave, not per page
  for (let from = size; ; from += size * wave) {
    const pages = await Promise.all(Array.from({ length: wave }, (_, i) => page(from + i * size, from + (i + 1) * size - 1)));
    for (const r of pages) if (take(r)) return out;
  }
}

// A double-click edit in the Contacts table, as a save of that contact's email (subject and body go together).
const EDITABLE: Record<string, { step: 1 | 2 | 3; part: "subject" | "body" }> = {
  subject1: { step: 1, part: "subject" }, body1: { step: 1, part: "body" }, body2: { step: 2, part: "body" }, body3: { step: 3, part: "body" },
};
export const EDITABLE_CELLS = Object.keys(EDITABLE);

export function contactCellEdit(row: ContactRow, field: string, value: string, oldValue: string | null)
  : { draftId: string; subject: string | null; body: string; base: { subject: string | null; body: string } } | null {
  const e = EDITABLE[field];
  if (!e) return null;
  const draftId = row[`draftId${e.step}`];
  const subject = row[`subject${e.step}`];
  const body = row[`body${e.step}`];
  if (!draftId || body === null) return null;
  // the grid has already written the new value into the row, so the text it started from comes from oldValue
  return e.part === "subject"
    ? { draftId, subject: value, body, base: { subject: oldValue, body } }
    : { draftId, subject, body: value, base: { subject, body: oldValue ?? "" } };
}

// Keyboard: Enter on a focused read-only cell opens the row's panel; on an editable cell AG Grid starts editing.
export const opensPanelOnKey = (key: string, editable: boolean) => key === "Enter" && !editable;
