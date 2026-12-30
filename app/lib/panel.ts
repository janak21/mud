// What the side panel shows, and pure shaping from Supabase rows. No I/O, so the tests need no database.
import type { RunLineInput } from "@/lib/run-line";
export type RawDraft = {
  draft_id: string; contact_id: string | null; step: number; channel: "email" | "linkedin_dm"; subject: string | null; body: string;
  proof_id: string | null; human_edited: boolean; qa_errors: string[];
  suggested_subject: string | null; suggested_body: string | null; suggested_proof_id: string | null;
};
export type RawRevision = { draft_id: string; subject: string | null; body: string; kind: string; author: string; created_at: string };
export type RawEvidence = {
  evidence_id: string; pain_id: number; signal_id: string; weight: "strong" | "weak"; quote: string; url: string;
  validated: boolean | null; validation_note: string | null;
};

export type RevisionItem = { at: string; author: string; kind: string; subject: string | null; body: string };
export type PanelDraft = {
  draftId: string; contactId: string | null; step: number; channel: "email" | "linkedin_dm"; subject: string | null; body: string;
  proofId: string | null; humanEdited: boolean; qaErrors: string[];
  suggestion: { subject: string | null; body: string; proofId: string | null } | null; history: RevisionItem[];
};
export type EvidenceItem = {
  id: string; pain: string; signal: string; weight: "strong" | "weak"; quote: string; url: string | null;
  validated: boolean | null; note: string | null; counted: boolean;
};
export type CompanyPanel = {
  companyId: string; domain: string; name: string; status: string; statusDetail: string | null;
  tier: string | null; pain: string | null; score: number | null; timing: number; leadPersona: string | null;
  rationale: string | null; unmatchedNotes: string | null;
  evidence: EvidenceItem[]; drafts: PanelDraft[]; copies: PanelDraft[];
  runLines: Record<number, RunLineInput>; // step -> the run that wrote it, null for Claude Code
  contacts: { contactId: string; name: string; title: string | null; email: string | null }[];
};
export type ContactPanel = {
  contactId: string; name: string; title: string | null; persona: string | null; email: string | null; emailStatus: string | null;
  linkedin: string | null; company: CompanyPanel; drafts: PanelDraft[];
};

// "2026-10-02T09:30:00.123+00:00" -> "2026-10-02 09:30 UTC": the same text on the server and in the browser.
export const utc = (iso: string) => `${new Date(iso).toISOString().slice(0, 16).replace("T", " ")} UTC`;
export const safeUrl = (u: string | null) => (u && /^https?:\/\//i.test(u) ? u : null);

export function panelDrafts(drafts: RawDraft[], revisions: RawRevision[]): PanelDraft[] {
  return [...drafts].sort((a, b) => a.step - b.step || a.channel.localeCompare(b.channel)).map((d) => ({
    draftId: d.draft_id, contactId: d.contact_id, step: d.step, channel: d.channel, subject: d.subject, body: d.body, proofId: d.proof_id,
    humanEdited: d.human_edited, qaErrors: d.qa_errors ?? [],
    suggestion: d.suggested_body !== null ? { subject: d.suggested_subject, body: d.suggested_body, proofId: d.suggested_proof_id } : null,
    history: revisions.filter((r) => r.draft_id === d.draft_id).sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((r) => ({ at: utc(r.created_at), author: r.author, kind: r.kind, subject: r.subject, body: r.body })),
  }));
}

export function evidenceItems(ev: RawEvidence[], counted: string[], pains: Map<number, string>, signals: Map<string, string>): EvidenceItem[] {
  const rank = (e: RawEvidence) => (counted.includes(e.evidence_id) ? 0 : 2) + (e.weight === "strong" ? 0 : 1);
  return [...ev].sort((a, b) => rank(a) - rank(b) || a.pain_id - b.pain_id).map((e) => ({
    id: e.evidence_id, pain: pains.get(e.pain_id) ?? `Pain ${e.pain_id}`, signal: signals.get(e.signal_id) ?? e.signal_id,
    weight: e.weight, quote: e.quote, url: safeUrl(e.url), validated: e.validated, note: e.validation_note,
    counted: counted.includes(e.evidence_id),
  }));
}

// A quote's lines. A quote is verbatim and often a scraped table, so its line breaks stay as data: the screen shows them
// apart, and the words are never changed.
export const quoteLines = (q: string) => q.split("\n").map((l) => l.trim()).filter(Boolean);

// The page a link goes to, read as an address: "example.com/pricing", not only the site.
export function pageOf(url: string) {
  try {
    const u = new URL(url);
    return (u.hostname.replace(/^www\./, "") + u.pathname).replace(/\/$/, "");
  } catch { return url; }
}

const STATUS: Record<string, string> = {
  NEW: "New", EXCLUDED: "Excluded", DUPLICATE: "Already contacted", SCRAPED: "Pages fetched", SCRAPE_FAILED: "Fetch failed",
  EVIDENCED: "Evidence found", PASS_A_FAILED: "Evidence step failed", VALIDATED: "Evidence checked", VALIDATION_FAILED: "Evidence check failed",
  DIAGNOSED: "Diagnosed", PASS_B_FAILED: "Diagnosis failed", DRAFTED: "Emails written", QA_FAILED: "Emails failed checks",
  READY_FOR_CONTACTS: "Waiting for contacts", NO_CONTACTS: "No contacts found", READY_TO_SEND: "Ready to send", SENT: "Sent",
};
export const statusLabel = (s: string) => STATUS[s] ?? s;
export const STATUSES = Object.keys(STATUS);
// What stopped on its way to Ready to send and needs a person: every failed step, or nobody to write to.
export const NEEDS_ATTENTION = STATUSES.filter((s) => s.endsWith("_FAILED") || s === "NO_CONTACTS");

const ACRONYM: Record<string, string> = { ceo: "CEO", cto: "CTO", cfo: "CFO", coo: "COO", vp: "VP", gtm: "GTM" };
export const personaLabel = (p: string | null) => (p
  ? p.toLowerCase().split("_").map((w) => ACRONYM[w] ?? w[0].toUpperCase() + w.slice(1)).join(" / ") : "None");

// One sentence per line: a sentence ends at . or ? followed by a space and a capital letter (so "Zeta.ai" stays whole).
export const sentences = (t: string | null) => (t ? t.split(/(?<=[.?])\s+(?=[A-Z])/).map((x) => x.trim()).filter(Boolean) : []);
