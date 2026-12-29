"use server";
// Push to HubSpot from any table: the CRM's and a campaign's. Owners and Editors alike; connecting is
// for Owners, on the Integrations page.
import { unstable_rethrow } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { loadCrmCompanies, loadCrmPeople, loadFindings } from "@/lib/data";
import { changed, hubspotSettings, planHubspot, pushHubspot, resultLine, type HubspotPlan } from "@/lib/hubspot";
import { ensureFields, hubspotApi, hubspotConnection, supabaseLinkStore } from "@/lib/hubspot-store";
import type { LeftOut } from "@/lib/export";
import type { Scope } from "@/lib/push";
import { errorText, reportError, stackOf } from "@/lib/app-errors";
import { DEMO_NOTE, isDemo } from "@/lib/demo";

const UUID = /^[0-9a-f-]{36}$/i;
const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && UUID.test(x)))].slice(0, 10000) : []);
const scope = (v: unknown): Scope => ({ contactIds: ids((v as Scope | null)?.contactIds), companyIds: ids((v as Scope | null)?.companyIds) });

async function reported<T>(f: () => Promise<T>): Promise<T | { error: string }> {
  try { return await f(); } catch (e) {
    unstable_rethrow(e);
    await reportError({ source: "action", message: errorText(e), detail: stackOf(e), path: "hubspot actions" });
    return { error: `The server failed: ${errorText(e)}` };
  }
}

async function plan(s: Scope): Promise<HubspotPlan> {
  const [companies, people] = await Promise.all([loadCrmCompanies(), loadCrmPeople()]);
  // findings only for the companies this push takes, then the plan again with them
  const going = new Set(planHubspot(companies, people, s).companies.map((c) => c.key));
  return planHubspot(companies, people, s, await loadFindings(companies.filter((c) => going.has(c.companyId))));
}

// The records that would go to this HubSpot account: never sent, or changed since.
const toSend = async (p: HubspotPlan, portal: string) => {
  const links = supabaseLinkStore(portal, "");
  const [co, ct, nt] = await Promise.all([links.links("company", p.companies.map((c) => c.key)), links.links("contact", p.contacts.map((c) => c.key)),
    links.links("note", p.notes.map((c) => c.key))]);
  return { companies: changed(p.companies, co), contacts: changed(p.contacts, ct), notes: changed(p.notes, nt) };
};
// The dialog's list, as kind:key: the push goes ahead only if it is still the same.
const keys = (s: Awaited<ReturnType<typeof toSend>>) => [...s.companies, ...s.contacts, ...s.notes].map((i) => `${i.kind}:${i.key}`).sort();

// One company in the preview: whether the company itself goes, and the people at it who go.
export type HubspotGroup = { company: string; sends: boolean; note: boolean; people: string[] };
export type HubspotSetup = {
  settingsReady: boolean; account: string | null; // null: not connected
  companies: { send: number; same: number }; contacts: { send: number; same: number }; notes: { send: number; same: number };
  leftOut: LeftOut[]; expect: string[]; groups: HubspotGroup[];
};

// What goes, company by company, so the person sees the people a company brings along before they push.
function groupsOf(p: HubspotPlan, s: Pick<HubspotPlan, "companies" | "contacts" | "notes">): HubspotGroup[] {
  const going = new Set(s.companies.map((c) => c.key)), noted = new Set(s.notes.map((c) => c.key));
  return p.companies.map((c) => ({ company: c.name, sends: going.has(c.key), note: noted.has(c.key), people: s.contacts.filter((x) => x.companyKey === c.key).map((x) => x.name) }))
    .filter((g) => g.sends || g.note || g.people.length);
}

export async function previewHubspotAction(input: { scope: Scope }): Promise<HubspotSetup | { error: string }> {
  return reported(async () => {
    await requireMember();
    const [p, conn] = await Promise.all([plan(scope(input?.scope)), hubspotConnection()]);
    const base = { settingsReady: !!hubspotSettings(), leftOut: p.leftOut };
    if (!conn) return { ...base, account: null, companies: { send: p.companies.length, same: 0 }, contacts: { send: p.contacts.length, same: 0 },
      notes: { send: p.notes.length, same: 0 }, expect: [], groups: groupsOf(p, p) };
    const s = await toSend(p, conn.accountId);
    return { ...base, account: conn.accountName ?? `HubSpot account ${conn.accountId}`,
      companies: { send: s.companies.length, same: p.companies.length - s.companies.length },
      contacts: { send: s.contacts.length, same: p.contacts.length - s.contacts.length },
      notes: { send: s.notes.length, same: p.notes.length - s.notes.length }, expect: keys(s), groups: groupsOf(p, s) };
  });
}

export type HubspotOutcome = { error?: string; ok?: string; failed?: string[] };

export async function pushHubspotAction(input: { scope: Scope; expect: string[] }): Promise<HubspotOutcome> {
  if (isDemo()) return { error: DEMO_NOTE };
  return reported(async () => {
    const me = await requireMember();
    const api = await hubspotApi();
    if (!api) return { error: hubspotSettings() ? "HubSpot is not connected. An Owner connects it on the Integrations page." : "HubSpot is not set up in this app's settings." };
    const p = await plan(scope(input?.scope));
    const expect = Array.isArray(input?.expect) ? input.expect.filter((x): x is string => typeof x === "string").sort() : [];
    if (keys(await toSend(p, api.portal)).join("\n") !== expect.join("\n")) return { error: "Some records changed since you opened this. Close it and open it again to review." };
    if (!expect.length) return { error: "Nothing to send: everything here is already in HubSpot as it is now." };
    await ensureFields(api); // a connection made before Mud score and signals existed gets them now
    const r = await pushHubspot(api.http, supabaseLinkStore(api.portal, me.email), p);
    const line = resultLine(r);
    if (!line && r.failed.length) return { error: `HubSpot took none of them: ${r.failed[0]}`, failed: r.failed };
    return { ok: r.failed.length ? `${line} ${r.failed.length} did not go and can be pushed again.` : line, failed: r.failed };
  });
}
