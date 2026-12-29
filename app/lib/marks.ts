// Contact removal and company exclusion from the app. Pure rules over a MarkStore, so the tests need no Supabase.
import type { AppUser } from "@/lib/users";

type Result = { error?: string };
export type MarkStore = {
  companyStatus(campaign: string, companyId: string): Promise<string | null>; // null when the company is not in the campaign
  contactOf(campaign: string, contactId: string): Promise<{ company_id: string; removed_at: string | null } | null>;
  removeContact(contactId: string, patch: { removed_at: string; removed_by: string; removed_reason: string }): Promise<{ changed: number } | { error: string }>;
  // Only when the status is still `from`, so two people cannot both change it.
  setStatus(campaign: string, companyId: string, from: string, to: string, detail: string): Promise<{ changed: number } | { error: string }>;
};

const MAX_REASON = 500;

// Soft removal: the row stays stored, so the engine's contact roster never adds the person back.
export async function removeContact(store: MarkStore, actor: AppUser, input: { campaign: string; contactId: string; reason: string }): Promise<Result> {
  const reason = input.reason.trim();
  if (!reason) return { error: "Write why this person is removed." };
  if (reason.length > MAX_REASON) return { error: `Keep the reason under ${MAX_REASON} characters.` };
  const k = await store.contactOf(input.campaign, input.contactId);
  if (!k) return { error: "This contact is not in this campaign." };
  if (k.removed_at) return { error: "This contact is already removed." };
  const r = await store.removeContact(input.contactId, { removed_at: new Date().toISOString(), removed_by: actor.email, removed_reason: reason });
  if ("error" in r) return r;
  return r.changed ? {} : { error: "This contact is already removed." };
}

// The same rule as exclude() in scripts/engine.py: allowed from any status except SENT.
export async function excludeCompany(store: MarkStore, actor: AppUser, input: { campaign: string; companyId: string; reason: string }): Promise<Result> {
  if (actor.role !== "owner") return { error: "Only an Owner can do this." };
  const reason = input.reason.trim();
  if (!reason) return { error: "Write why this company is excluded." };
  if (reason.length > MAX_REASON) return { error: `Keep the reason under ${MAX_REASON} characters.` };
  const cur = await store.companyStatus(input.campaign, input.companyId);
  if (!cur) return { error: "This company is not in this campaign." };
  if (cur === "SENT") return { error: "A company that was already sent cannot be excluded." };
  if (cur === "EXCLUDED") return { error: "This company is already excluded." };
  const r = await store.setStatus(input.campaign, input.companyId, cur, "EXCLUDED", `${reason} (excluded by ${actor.email})`);
  if ("error" in r) return r;
  return r.changed ? {} : { error: "Someone changed this company meanwhile. Reload and try again." };
}
