// The CRM: every company and every person across campaigns, one row each. Pure joins, so the tests need no database.
import { linkedinKey } from "@/lib/export";
import { painLabel } from "@/lib/rows";

export type CampaignRef = { id: string; name: string };
export type CrmCompanyRow = {
  companyId: string; name: string; domain: string; country: string | null;
  campaigns: CampaignRef[]; campaignNames: string; // newest first; the names joined, for search and export
  campaign: string; // the newest campaign: the row opens there
  tier: string | null; pain: string | null; status: string; people: number; added: string; // added = when the newest campaign took it in
};
export type CrmPersonRow = {
  contactId: string; campaign: string; // the newest copy of this person, and its campaign: the row opens there
  contactIds: string[]; // every copy (an edit changes them all)
  name: string; title: string | null; persona: string | null; email: string | null; emailStatus: string | null; linkedin: string | null;
  company: string; companyId: string; domain: string; campaigns: CampaignRef[]; campaignNames: string; added: string;
};

type RawCompany = { company_id: string; campaign_id: string; status: string; created_at: string;
  companies: { domain: string; name: string | null; hq_country: string | null } | null };
type RawDiagnosis = { company_id: string; campaign_id: string; tier: string; pain_id?: number | null };
export type RawPerson = {
  contact_id: string; campaign_id: string; company_id: string; created_at: string; full_name: string; title: string | null; persona: string | null;
  email: string | null; email_status: string | null; linkedin_url: string | null; companies: { domain: string; name: string | null } | null;
};

// One person in many campaigns is one row: the same LinkedIn profile, else the same email, else just this contact.
export const personKey = (p: { contact_id: string; email: string | null; linkedin_url: string | null }) =>
  linkedinKey(p.linkedin_url) ?? p.email?.trim().toLowerCase() ?? p.contact_id;

const newestFirst = <T extends { created_at: string }>(a: T, b: T) => b.created_at.localeCompare(a.created_at);

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const t of items) out.set(key(t), [...(out.get(key(t)) ?? []), t]);
  return out;
}

function refs(ids: string[], names: Map<string, string>): CampaignRef[] {
  return [...new Set(ids)].map((id) => ({ id, name: names.get(id) ?? id }));
}

const newest = (d: RawDiagnosis | undefined, pains: Map<number, string>) =>
  ({ tier: d?.tier ?? null, pain: d ? painLabel(d.pain_id ?? null, pains) : null });

export function crmCompanies(cc: RawCompany[], dx: RawDiagnosis[], people: RawPerson[], names: Map<string, string>,
  pains = new Map<number, string>()): CrmCompanyRow[] {
  const diagnosis = new Map(dx.map((d) => [`${d.campaign_id}/${d.company_id}`, d]));
  const peopleBy = new Map([...groupBy(people, (p) => p.company_id)].map(([id, ps]) => [id, new Set(ps.map(personKey)).size]));
  return [...groupBy(cc, (c) => c.company_id)].map(([companyId, rows]) => {
    const all = rows.sort(newestFirst);
    const top = all[0];
    const campaigns = refs(all.map((r) => r.campaign_id), names);
    return {
      companyId, name: top.companies?.name ?? top.companies?.domain ?? "?", domain: top.companies?.domain ?? "?",
      country: top.companies?.hq_country ?? null, campaigns, campaignNames: campaigns.map((c) => c.name).join(", "),
      campaign: top.campaign_id, status: top.status, ...newest(diagnosis.get(`${top.campaign_id}/${companyId}`), pains),
      people: peopleBy.get(companyId) ?? 0, added: top.created_at,
    };
  }).sort((a, b) => b.added.localeCompare(a.added) || a.name.localeCompare(b.name));
}

export function crmPeople(raw: RawPerson[], names: Map<string, string>): CrmPersonRow[] {
  return [...groupBy(raw, personKey).values()].map((rows): CrmPersonRow => {
    const all = rows.sort(newestFirst);
    const top = all[0];
    // the newest copy wins; a field it lacks comes from an older copy
    const pick = <K extends keyof RawPerson>(k: K) => all.find((r) => r[k] != null)?.[k] ?? null;
    const mail = all.find((r) => r.email); // the email and its check travel together
    const campaigns = refs(all.map((r) => r.campaign_id), names);
    return {
      contactId: top.contact_id, campaign: top.campaign_id, contactIds: all.map((r) => r.contact_id),
      name: top.full_name, title: pick("title"), persona: pick("persona"),
      email: mail?.email ?? null, emailStatus: mail?.email_status ?? null, linkedin: pick("linkedin_url"),
      company: top.companies?.name ?? top.companies?.domain ?? "?", companyId: top.company_id, domain: top.companies?.domain ?? "?",
      campaigns, campaignNames: campaigns.map((c) => c.name).join(", "), added: top.created_at,
    };
  }).sort((a, b) => b.added.localeCompare(a.added) || a.name.localeCompare(b.name));
}
