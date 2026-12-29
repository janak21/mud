// Which contacts go into an export, and the two CSV files. Pure, so the tests need no Supabase.
import type { Qa } from "@/lib/drafts";

export type ExportDraft = {
  draftId: string; step: number; subject: string | null; body: string; proofId: string | null;
};
// Instantly takes email copy; OutFlo takes the contact only (LinkedIn), until the engine writes LinkedIn messages.
export type Destination = "instantly" | "outflo";
export type ExportCandidate = {
  contactId: string; companyId: string; name: string; title: string | null; persona: string | null; email: string | null; emailStatus: string | null; linkedin: string | null;
  removed: boolean; pushedTo: Destination[]; /* sequencers it already went to in this campaign */ company: string; domain: string; companyStatus: string; tier: string | null; pain: string | null;
  points: number | null; leadPersona: string | null; evidenceLinks: string[]; drafts: ExportDraft[]; // email drafts
};
export type Touch = { email: string | null; linkedin: string | null; campaign: string; at: string };
export type ExportRow = {
  contactId: string; company: string; domain: string; tier: string | null; pain: string | null; points: number | null; leadPersona: string | null;
  name: string; title: string | null; persona: string | null; email: string; linkedin: string | null;
  subject1: string | null; body1: string | null; subject2: string | null; body2: string | null; subject3: string | null; body3: string | null;
  qaWarnings: string[]; evidenceLinks: string[]; draftIds: string[];
};
export type LeftOut = { contactId: string; name: string; company: string; reason: string };
export type ExportPlan = { rows: ExportRow[]; leftOut: LeftOut[]; noEmails: number; alreadyExported: number };

// "https://ke.linkedin.com/in/Ana-Old/?x" -> "linkedin.com/in/ana-old": the same person in any URL form, any subdomain.
export function linkedinKey(url: string | null): string | null {
  if (!url) return null;
  const k = url.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^([a-z0-9-]+\.)*linkedin\.com\//, "linkedin.com/")
    .split(/[?#]/)[0].replace(/\/+$/, "");
  return k || null;
}

export function splitName(full: string): { first: string; last: string } {
  const [first = "", ...rest] = full.trim().split(/\s+/);
  return { first, last: rest.join(" ") };
}

// Instantly's editor is HTML: escape the text, then a line break becomes <br>.
export const htmlBody = (text: string | null) =>
  (text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");

const day = (iso: string) => new Date(iso).toISOString().slice(0, 10);

export function planExport(cands: ExportCandidate[], touches: Touch[], qa: Qa, cooldownDays: number, now: Date, dest: Destination = "instantly"): ExportPlan {
  const since = now.getTime() - cooldownDays * 86_400_000;
  const recent = touches.filter((t) => new Date(t.at).getTime() >= since).sort((a, b) => b.at.localeCompare(a.at));
  const byEmail = new Map<string, Touch>();
  const byLinkedin = new Map<string, Touch>();
  for (const t of recent) {
    if (t.email && !byEmail.has(t.email.toLowerCase())) byEmail.set(t.email.toLowerCase(), t);
    const li = linkedinKey(t.linkedin);
    if (li && !byLinkedin.has(li)) byLinkedin.set(li, t);
  }
  const plan: ExportPlan = { rows: [], leftOut: [], noEmails: 0, alreadyExported: 0 };
  for (const c of cands) {
    if (c.pushedTo.includes(dest)) { plan.alreadyExported++; continue; }
    const email = dest === "instantly"; // OutFlo gets the contact only: no email, copy or email QA needed
    const drafts = [...c.drafts].sort((a, b) => a.step - b.step);
    if (email && !drafts.length) { plan.noEmails++; continue; }
    const out = (reason: string) => plan.leftOut.push({ contactId: c.contactId, name: c.name, company: c.company, reason });
    if (c.removed) { out("removed"); continue; }
    if (email && (c.emailStatus !== "valid" || !c.email)) { out(`email not verified (${c.emailStatus ?? "none"})`); continue; }
    if (!email && !linkedinKey(c.linkedin)) { out("no LinkedIn URL"); continue; }
    if (c.companyStatus !== "READY_TO_SEND") { out(`company is ${c.companyStatus}`); continue; }
    const results = drafts.map((d) => ({ d, q: qa({ step: d.step, channel: "email", subject: d.subject, body: d.body, proof_id: d.proofId }) }));
    const blocked = email && results.find((r) => r.q.blocking.length);
    if (blocked) { out(`email ${blocked.d.step} blocks export: ${blocked.q.blocking[0]}`); continue; }
    const touch = (c.email ? byEmail.get(c.email.toLowerCase()) : undefined) ?? (linkedinKey(c.linkedin) ? byLinkedin.get(linkedinKey(c.linkedin)!) : undefined);
    if (touch) { out(`contacted on ${day(touch.at)} in ${touch.campaign} (${cooldownDays}-day cooldown)`); continue; }
    const step = (n: number) => drafts.find((d) => d.step === n);
    plan.rows.push({
      contactId: c.contactId, company: c.company, domain: c.domain, tier: c.tier, pain: c.pain, points: c.points, leadPersona: c.leadPersona,
      name: c.name, title: c.title, persona: c.persona, email: c.email ?? "", linkedin: c.linkedin,
      subject1: step(1)?.subject ?? null, body1: step(1)?.body ?? null, subject2: step(2)?.subject ?? null, body2: step(2)?.body ?? null,
      subject3: step(3)?.subject ?? null, body3: step(3)?.body ?? null,
      qaWarnings: results.flatMap((r) => r.q.errors.map((e) => `Email ${r.d.step}: ${e}`)),
      evidenceLinks: c.evidenceLinks,
      draftIds: drafts.map((d) => d.draftId),
    });
  }
  return plan;
}

// --- CSV (RFC 4180: every field quoted, quotes doubled, CRLF between rows)
const FORMULA = /^[=+\-@\t\r]/;
const quote = (v: string) => `"${v.replace(/"/g, '""')}"`;
const guard = (v: string | null | undefined) => { const s = v ?? ""; return FORMULA.test(s) ? `'${s}` : s; };      // spreadsheet cells
const guardText = (v: string | null | undefined) => { const s = v ?? ""; return FORMULA.test(s) ? ` ${s}` : s; }; // email text: a ' would show
const csv = (headers: string[], rows: string[][]) => [headers, ...rows].map((r) => r.map(quote).join(",")).join("\r\n") + "\r\n";

export const INSTANTLY_HEADERS = ["email", "first_name", "last_name", "company_name", "job_title", "website", "linkedin",
  "subject_1", "body_1", "subject_2", "body_2", "subject_3", "body_3"];

export function instantlyCsv(rows: ExportRow[]): string {
  return csv(INSTANTLY_HEADERS, rows.map((r) => {
    const n = splitName(r.name);
    return [r.email, guard(n.first), guard(n.last), guard(r.company), guard(r.title), guard(`https://${r.domain}`), guard(r.linkedin),
      guardText(r.subject1), guardText(htmlBody(r.body1)), guardText(r.subject2), guardText(htmlBody(r.body2)),
      guardText(r.subject3), guardText(htmlBody(r.body3))];
  }));
}

const FULL_HEADERS = ["company", "domain", "tier", "pain", "points", "lead_persona", "contact", "title", "persona", "email", "linkedin",
  "subject_1", "body_1", "subject_2", "body_2", "subject_3", "body_3", "qa_warnings", "evidence_links"];

// For the client's records, opened in a spreadsheet: a byte order mark so Excel reads UTF-8, and every cell guarded.
export function fullCsv(rows: ExportRow[]): string {
  return "\uFEFF" + csv(FULL_HEADERS, rows.map((r) => [r.company, r.domain, r.tier, r.pain, r.points === null ? "" : String(r.points), r.leadPersona,
    r.name, r.title, r.persona, r.email, r.linkedin, r.subject1, r.body1, r.subject2, r.body2, r.subject3, r.body3,
    r.qaWarnings.join("\n"), r.evidenceLinks.join("\n")].map(guard)));
}

// --- the batch, in Supabase (export-store.ts)
export type PushResult = { contactId: string; remoteId: string | null; error: string | null };
export type ExportStore = {
  candidates(campaign: string): Promise<ExportCandidate[]>;
  touches(campaign: string, emails: string[], linkedins: string[], sinceIso: string): Promise<Touch[]>;
  cooldownDays(campaign: string): Promise<number>;
  // Saves the batch and its rows at once, or nothing when a contact changed or went to this sequencer meanwhile.
  saveBatch(batch: { campaign: string; by: string; leftOut: LeftOut[]; destination: Destination; status: "pushing" | "done" }, rows: ExportRow[])
    : Promise<{ batchId: string } | { error: string }>;
  // What the sequencer answered: its campaign, and each contact's lead id or error.
  finishBatch(batchId: string, target: { id: string | null; name: string }, results: PushResult[]): Promise<void>;
};
