import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import type { MarkStore } from "@/lib/marks";

// Writes with the secret key: the caller (a server action) has already checked who is asking.
export function supabaseMarkStore(): MarkStore {
  const db = adminClient();
  return {
    async companyStatus(campaign, companyId) {
      const { data } = await db.from("campaign_companies").select("status").eq("campaign_id", campaign).eq("company_id", companyId).maybeSingle();
      return data?.status ?? null;
    },
    async contactOf(campaign, contactId) {
      const { data } = await db.from("contacts").select("company_id, removed_at").eq("campaign_id", campaign).eq("contact_id", contactId).maybeSingle();
      return data ?? null;
    },
    async removeContact(contactId, patch) {
      // only while not removed yet, so a second remover cannot overwrite the first reason
      const { data, error } = await db.from("contacts").update(patch).eq("contact_id", contactId).is("removed_at", null).select("contact_id");
      return error ? { error: error.message } : { changed: data?.length ?? 0 };
    },
    async setStatus(campaign, companyId, from, to, detail) {
      const { data, error } = await db.from("campaign_companies").update({ status: to, status_detail: detail })
        .eq("campaign_id", campaign).eq("company_id", companyId).eq("status", from).select("company_id");
      return error ? { error: error.message } : { changed: data?.length ?? 0 };
    },
  };
}
