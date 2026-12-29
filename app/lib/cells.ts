// Spreadsheet edits from the tables: which cells change, the values they take, and who may change them.
// Pure rules over a CellStore, so the tests need no Supabase.
import { STATUSES, statusLabel } from "@/lib/panel";
import { painLabel } from "@/lib/rows";
import type { AppUser } from "@/lib/users";
import { PERSONAS } from "@/lib/personas";
export { PERSONAS };

type Result = { error?: string };
export const TIERS = ["A", "B", "C"];
export const EMAIL_CHECKS = ["valid", "catch_all", "risky", "invalid", "unknown"];
export const FORK = painLabel(null, new Map()); // the pain cell of a Tier C company: no pain asserted

export type CompanyField = "status" | "tier" | "pain" | "leadPersona" | "country";
export type ContactField = "title" | "email" | "emailStatus" | "persona" | "linkedin";
export const COMPANY_FIELDS: CompanyField[] = ["status", "tier", "pain", "leadPersona", "country"];
export const CONTACT_FIELDS: ContactField[] = ["title", "email", "emailStatus", "persona", "linkedin"];

export type CellStore = {
  companyRow(campaign: string, companyId: string): Promise<{ status: string; diagnosis: { tier: string; painId: number | null } | null } | null>;
  pains(): Promise<{ pain_id: number; name: string }[]>;
  contacts(ids: string[]): Promise<{ contact_id: string; removed_at: string | null }[]>;
  // Only when the status is still `from`, so two people cannot both change it.
  setStatus(campaign: string, companyId: string, from: string, to: string, detail: string): Promise<{ changed: number } | { error: string }>;
  updateDiagnosis(campaign: string, companyId: string, patch: { tier?: string; pain_id?: number | null; lead_persona?: string | null }): Promise<Result>;
  updateCompany(companyId: string, patch: { hq_country: string | null }): Promise<Result>;
  updateContacts(ids: string[], patch: { title?: string | null; email?: string | null; email_status?: string | null; persona?: string | null; linkedin_url?: string | null }): Promise<Result>;
};

// Free text: trimmed, empty means no value, with a length cap.
function text(value: string, max: number, what: string): { value: string | null } | { error: string } {
  const v = value.trim();
  if (v.length > max) return { error: `Keep the ${what} under ${max} characters.` };
  return { value: v || null };
}
const oneOf = (value: string, list: string[], what: string) =>
  (list.includes(value) ? { value } : { error: `Pick a ${what} from the list.` });

export async function editCompanyCell(store: CellStore, actor: AppUser,
  input: { campaign: string; companyId: string; field: string; value: string }): Promise<Result> {
  const { campaign, companyId, field, value } = input;
  if (!COMPANY_FIELDS.includes(field as CompanyField)) return { error: "This column cannot be edited." };
  const row = await store.companyRow(campaign, companyId);
  if (!row) return { error: "This company is not in this campaign." };

  if (field === "country") {
    const v = text(value, 80, "country");
    return "error" in v ? v : store.updateCompany(companyId, { hq_country: v.value });
  }
  if (field === "status") {
    // the engine resumes from the status, so this is an Owner's call, as excluding is
    if (actor.role !== "owner") return { error: "Only an Owner can change a status." };
    if (!STATUSES.includes(value)) return { error: "Pick a status from the list." };
    if (row.status === "SENT") return { error: "This company was already sent. Its status stays Sent." };
    if (row.status === value) return {};
    const r = await store.setStatus(campaign, companyId, row.status, value,
      `Changed from ${statusLabel(row.status)} by ${actor.email} in the app.`);
    if ("error" in r) return r;
    return r.changed ? {} : { error: "Someone changed this status a moment ago. Reload to see it." };
  }
  // tier, pain and lead persona live on the diagnosis
  const dx = row.diagnosis;
  if (!dx) return { error: "This company has no diagnosis yet, so there is no tier, pain or lead persona to change." };
  if (field === "tier") {
    const v = oneOf(value, TIERS, "tier");
    if ("error" in v) return v;
    if (v.value !== "C" && dx.painId === null) return { error: "Tier A and B need a pain. Pick the pain first, then the tier." };
    return store.updateDiagnosis(campaign, companyId, { tier: v.value });
  }
  if (field === "leadPersona") {
    if (!value) return store.updateDiagnosis(campaign, companyId, { lead_persona: null });
    const v = oneOf(value, PERSONAS, "persona");
    return "error" in v ? v : store.updateDiagnosis(campaign, companyId, { lead_persona: v.value });
  }
  // pain: the cell shows the name; Tier C's fork email asserts none
  if (value === FORK) {
    if (dx.tier !== "C") return { error: "Tier A and B need a pain. Set the tier to C first for a fork email." };
    return store.updateDiagnosis(campaign, companyId, { pain_id: null });
  }
  const pain = (await store.pains()).find((p) => p.name === value);
  return pain ? store.updateDiagnosis(campaign, companyId, { pain_id: pain.pain_id }) : { error: "Pick a pain from the list." };
}

// One person can be several contact rows (one per campaign, in the CRM): an edit changes every copy.
export async function editContactCell(store: CellStore, _actor: AppUser,
  input: { contactIds: string[]; field: string; value: string }): Promise<Result> {
  const { contactIds, field, value } = input;
  if (!CONTACT_FIELDS.includes(field as ContactField)) return { error: "This column cannot be edited." };
  if (!contactIds.length) return { error: "No contact to change." };
  const found = await store.contacts(contactIds);
  if (found.length !== new Set(contactIds).size || found.some((k) => k.removed_at)) return { error: "This contact is not in the review any more." };

  const save = (patch: Parameters<CellStore["updateContacts"]>[1]) => store.updateContacts(contactIds, patch);
  if (field === "title") { const v = text(value, 200, "title"); return "error" in v ? v : save({ title: v.value }); }
  if (field === "email") {
    const v = value.trim().toLowerCase();
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { error: "That is not an email address." };
    return save({ email: v || null });
  }
  if (field === "linkedin") {
    const v = text(value, 300, "LinkedIn link");
    if ("error" in v) return v;
    if (v.value && !/linkedin\.com\//i.test(v.value)) return { error: "Paste a LinkedIn profile link (linkedin.com/in/…)." };
    return save({ linkedin_url: v.value });
  }
  if (field === "emailStatus") {
    if (!value) return save({ email_status: null });
    const v = oneOf(value, EMAIL_CHECKS, "email check");
    return "error" in v ? v : save({ email_status: v.value });
  }
  if (!value) return save({ persona: null });
  const v = oneOf(value, PERSONAS, "persona");
  return "error" in v ? v : save({ persona: v.value });
}
