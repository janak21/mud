"use server";
import { requireMember } from "@/lib/auth";
import { supabaseMarkStore } from "@/lib/mark-store";
import { excludeCompany, removeContact } from "@/lib/marks";
import { eachRow, tally } from "@/lib/bulk";
import { DEMO_NOTE, isDemo } from "@/lib/demo";

type ActionResult = { error?: string; ok?: string };
const str = (v: unknown) => (typeof v === "string" ? v : "");

// The caller says live.changed(): the open sheet and panel reload what changed (lib/live.ts), not the whole page.
function done(r: { error?: string }, ok: string): ActionResult {
  if (r.error) return { error: r.error };
  return { ok };
}

export async function removeContactAction(input: { campaign: string; contactId: string; reason: string }): Promise<ActionResult> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireMember();
  const campaign = str(input?.campaign);
  return done(await removeContact(supabaseMarkStore(), me, { campaign, contactId: str(input?.contactId), reason: str(input?.reason) }),
    "Removed. Later contact runs will not add this person back.");
}

export async function excludeCompanyAction(input: { campaign: string; companyId: string; reason: string }): Promise<ActionResult> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireMember();
  const campaign = str(input?.campaign);
  return done(await excludeCompany(supabaseMarkStore(), me, { campaign, companyId: str(input?.companyId), reason: str(input?.reason) }),
    "Excluded.");
}

// The table's selection bar: the same rules as one row, run row by row, with one reason for all of them.
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 1000) : []);

export async function removeContactsAction(input: { campaign: string; contactIds: string[]; reason: string }): Promise<ActionResult> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireMember();
  const campaign = str(input?.campaign), reason = str(input?.reason), store = supabaseMarkStore();
  const { done: n, errors } = await eachRow(ids(input?.contactIds), (contactId) => removeContact(store, me, { campaign, contactId, reason }));
  const r = tally("Removed", n, errors);
  return r;
}

export async function excludeCompaniesAction(input: { campaign: string; companyIds: string[]; reason: string }): Promise<ActionResult> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireMember();
  const campaign = str(input?.campaign), reason = str(input?.reason), store = supabaseMarkStore();
  const { done: n, errors } = await eachRow(ids(input?.companyIds), (companyId) => excludeCompany(store, me, { campaign, companyId, reason }));
  const r = tally("Excluded", n, errors);
  return r;
}
